-- 챙겨주기: 테이블·제약·RLS와 보내기(07-care, ADR-0017, ADR-0022). CARE-R1, R2, R7, R9, R11~R13, R15
-- 챙겨주기는 일회성이다. 보호자(sender)가 보내면 받는 사람(receiver)에게 바로 1회 가고(send_care),
-- 확인할 때까지 정한 간격·횟수로 다시 알린다(care_tick, 20261123000203). 수락 절차는 없다.
-- 모든 푸시는 push_outbox 행으로 넣는다. 실제 발송은 M2 send-push가 한다.

-- ─── 테이블 ───────────────────────────────────────────────────────────

-- 챙겨주기 한 건 = 보내기 한 번
create table public.care_reminders (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  message text not null,
  emoji text null,
  repeat_interval_min int not null,
  -- 첫 알림을 포함한 총 발송 횟수
  max_repeats int not null,
  sent_count int not null default 0,
  last_sent_at timestamptz null,
  acknowledged_at timestamptz null,
  status text not null default 'sending'
    check (status in ('sending', 'acknowledged', 'missed', 'canceled')),
  created_at timestamptz not null default public.app_now(),
  constraint care_reminders_interval_check check (repeat_interval_min between 1 and 60),
  constraint care_reminders_repeats_check check (max_repeats between 1 and 10),
  -- 공백만 있는 문구는 받는 사람이 알아볼 수 없다(앱 zod도 trim 뒤 1자 이상)
  constraint care_reminders_message_check check (char_length(message) between 1 and 50 and btrim(message) <> ''),
  -- 이모지 하나(앱은 챌린지 아이콘 허용 목록으로 고른다). 합성 이모지를 위해 16자까지 둔다(CARE-R15)
  constraint care_reminders_emoji_check check (emoji is null or (char_length(emoji) between 1 and 16 and btrim(emoji) <> '')),
  constraint care_reminders_sent_count_check check (sent_count between 0 and max_repeats),
  constraint care_reminders_not_self_check check (sender_id <> receiver_id)
);
alter table public.care_reminders enable row level security;
-- 다시 알리기 대상 찾기(care_dispatch_due, care_mark_missed)
create index care_reminders_due_idx on public.care_reminders (last_sent_at) where status = 'sending';
-- 그룹 목록(care_list)
create index care_reminders_group_idx on public.care_reminders (group_id, created_at desc);
create index care_reminders_sender_idx on public.care_reminders (sender_id);
create index care_reminders_receiver_idx on public.care_reminders (receiver_id);
-- 같은 보호자→같은 받는 사람은 다시 알리는 중인 챙겨주기 1건만(그룹과 상관없이, CARE-R16, #42).
-- send_care가 먼저 검사해 care_already_sending을 내고, 이 인덱스가 최종 판정한다.
create unique index care_reminders_one_sending_idx on public.care_reminders (sender_id, receiver_id)
  where status = 'sending';

-- 받는 사람이 그 그룹에서 그 보호자의 챙겨주기를 그만 받기로 한 기록(CARE-R9)
create table public.care_stops (
  group_id uuid not null references public.groups (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default public.app_now(),
  primary key (group_id, receiver_id, sender_id),
  constraint care_stops_not_self_check check (receiver_id <> sender_id)
);
alter table public.care_stops enable row level security;
create index care_stops_sender_idx on public.care_stops (sender_id);

-- ─── RLS와 표 권한 ────────────────────────────────────────────────────
-- 앱은 읽기만 한다. 쓰기는 RPC(security definer)로만 한다(CARE-R7).

revoke insert, update, delete on public.care_reminders from anon, authenticated;
revoke insert, update, delete on public.care_stops from anon, authenticated;

create policy care_reminders_select on public.care_reminders
  for select to authenticated
  using ((select auth.uid()) in (sender_id, receiver_id));

create policy care_stops_select on public.care_stops
  for select to authenticated
  using (receiver_id = (select auth.uid()));

-- ─── push_outbox 확장 ─────────────────────────────────────────────────

alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('chat', 'activity', 'nudge', 'media_expiring', 'care_reminder', 'care_status'));
-- Expo categoryId(챙겨주기 알림의 "확인" 버튼용)
alter table public.push_outbox add column category_id text null;

-- 반환 모양이 바뀌므로 drop 후 다시 만든다. 본문은 M2와 같고 category_id만 더했다.
drop function public.claim_push_batch();
create function public.claim_push_batch()
returns table (user_id uuid, title text, body text, data jsonb, thread_id text, category_id text, outbox_ids bigint[])
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := public.app_now();
begin
  -- 동시 호출을 줄 세운다(skip locked와 함께 같은 행이 두 호출에 나가지 않게 한다).
  perform pg_advisory_xact_lock(hashtext('claim_push_batch'));

  delete from public.push_outbox o
  where o.sent_at is not null
    and o.sent_at < v_now - case when o.kind = 'media_expiring' then interval '40 days' else interval '1 day' end;

  return query
  with pending as materialized (
    select o.id
    from public.push_outbox o
    where o.sent_at is null
    order by o.id
    for update skip locked
  ),
  marked as (
    update public.push_outbox o set sent_at = v_now
    from pending p
    where o.id = p.id
    returning o.id, o.user_id, o.title, o.body, o.data, o.thread_id, o.category_id
  )
  select m.user_id, m.title, m.body, m.data, m.thread_id, m.category_id, array[m.id]
  from marked m
  order by m.id;
end
$$;
-- drop 후 다시 만들면 기본 권한이 되살아나므로 다시 회수한다(보안 검토)
revoke execute on function public.claim_push_batch() from public, anon, authenticated;
grant execute on function public.claim_push_batch() to service_role;

-- ─── 내부 함수 ────────────────────────────────────────────────────────

-- uid가 그 그룹의 현재 멤버인가(left_at is null). is_group_member와 달리 호출자가 아닌 임의의 사람을 본다.
create or replace function public.is_active_member(gid uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = gid and m.user_id = uid and m.left_at is null
  )
$$;
revoke execute on function public.is_active_member(uuid, uuid) from public, anon, authenticated;

-- 받는 사람이 보호자를 차단했는가. M3에서는 차단 기능이 없어 항상 false, M5(SOC-R6)에서 교체한다.
-- care_push_round 한 곳에서만 읽는다(첫 알림과 다시 알리기 푸시를 함께 막는다).
create or replace function public.care_blocked(p_receiver uuid, p_sender uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select false
$$;
revoke execute on function public.care_blocked(uuid, uuid) from public, anon, authenticated;

-- 받는 사람이 푸시를 받지 못할 수 있는가(CARE-R13): 토큰 0개, 또는 마지막 접속이 없거나 14일보다 오래됨.
-- (send-push가 DeviceNotRegistered 토큰을 지우므로 "모든 토큰이 무효"도 "토큰 0개"로 잡힌다.)
create or replace function public.care_receiver_unreachable(p_receiver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.push_tokens t where t.user_id = p_receiver)
      or coalesce(
           (select p.last_seen_at is null or p.last_seen_at < public.app_now() - interval '14 days'
              from public.profiles p where p.id = p_receiver),
           true)
$$;
revoke execute on function public.care_receiver_unreachable(uuid) from public, anon, authenticated;

-- 그 챙겨주기의 현재 sent_count 회차 푸시 1행을 받는 사람에게 넣는다(CARE-R2, R3).
-- 차단이면 넣지 않는다. 회차 진행(sent_count)은 부르는 쪽이 정하므로 차단과 상관없이 같다(SOC-R6).
create or replace function public.care_push_round(p_reminder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.care_reminders;
begin
  select * into r from public.care_reminders where id = p_reminder_id;
  if not found or public.care_blocked(r.receiver_id, r.sender_id) then
    return;
  end if;
  insert into public.push_outbox (user_id, group_id, kind, title, body, data, thread_id, category_id)
  values (
    r.receiver_id, r.group_id, 'care_reminder',
    public.nickname_of(r.sender_id) || '님의 챙겨주기',
    coalesce(r.emoji || ' ', '') || r.message || ' (' || r.sent_count || '/' || r.max_repeats || ')',
    jsonb_build_object('kind', 'care_reminder', 'reminderId', r.id),
    null, 'care_reminder'
  );
end
$$;
revoke execute on function public.care_push_round(uuid) from public, anon, authenticated;

-- 보호자(p_sender_id)에게 상태 통보 1행을 넣는다(CARE-R4, R5, R9).
-- acknowledged·missed는 그 챙겨주기의 메시지를 문구에 쓴다. stopped는 챙겨주기 한 건이 아니라 보호자 단위라 reminderId가 없다.
create or replace function public.care_notify(
  p_group_id uuid,
  p_sender_id uuid,
  p_receiver_id uuid,
  p_event text,
  p_reminder_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receiver text := public.nickname_of(p_receiver_id);
  v_message text;
  v_body text;
begin
  if p_reminder_id is not null then
    select message into v_message from public.care_reminders where id = p_reminder_id;
    if not found then
      raise exception 'care_notify: reminder % not found', p_reminder_id;
    end if;
  end if;

  v_body := case p_event
    when 'acknowledged' then v_receiver || '님이 ''' || v_message || '''를 확인했어요'
    when 'missed' then v_receiver || '님이 ''' || v_message || '''를 확인하지 않았어요'
    when 'stopped' then v_receiver || '님이 챙겨주기를 그만 받기로 했어요'
  end;
  if v_body is null then
    raise exception 'unknown care event: %', p_event;
  end if;

  insert into public.push_outbox (user_id, group_id, kind, title, body, data)
  values (
    p_sender_id, p_group_id, 'care_status', '챙겨주기', v_body,
    jsonb_build_object('kind', 'care_status', 'groupId', p_group_id)
      || case when p_reminder_id is null then '{}'::jsonb else jsonb_build_object('reminderId', p_reminder_id) end
  );
end
$$;
revoke execute on function public.care_notify(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;

-- ─── RPC ──────────────────────────────────────────────────────────────

-- 보내기(CARE-R1, R2, R9, R13, R16). 행을 sending·sent_count 1로 넣고 첫 회차 푸시를 바로 outbox에 넣는다.
-- 여기서 넣는 1행은 M2 문 트리거가 send-push를 바로 깨운다(app.push_kick_defer는 care_tick만 쓴다).
-- 값 검사는 테이블 제약이 한다. may_not_receive는 보내기 화면 안내용이다.
create or replace function public.send_care(
  p_group_id uuid,
  p_receiver_id uuid,
  p_message text,
  p_emoji text,
  p_repeat_interval_min int,
  p_max_repeats int
)
returns table (reminder_id uuid, may_not_receive boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  -- 같은 (보호자, 받는 사람) 쌍의 보내기끼리 줄 세운다(그룹과 상관없음, CARE-R16). 잠금 순서는 늘 쌍 → 그룹 키다.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('care-pair:' || p_receiver_id::text || ':' || v_uid::text, 0)
  );
  -- 동시에 일어나는 그만 받기(stop_care_from)와 줄 세운다: 같은 (그룹, 받는 사람, 보호자) 키의 트랜잭션 잠금.
  -- 잠금을 얻은 뒤의 문은 먼저 커밋된 care_stops를 본다(코드 리뷰 2026-11-25).
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('care:' || p_group_id::text || ':' || p_receiver_id::text || ':' || v_uid::text, 0)
  );
  -- 동시에 일어나는 그룹 나가기(left_at 갱신·행 삭제)와 줄 세운다: 두 멤버 행을 for share로 잠가,
  -- 나가기가 먼저면 아래 멤버 검사에서 걸리고, 보내기가 먼저면 나가기 트리거(end_care_for_member)가 이 행을 본다.
  perform 1 from public.group_members m
  where m.group_id = p_group_id and m.user_id in (v_uid, p_receiver_id) and m.left_at is null
  for share;
  if not public.is_active_member(p_group_id, v_uid)
     or not public.is_active_member(p_group_id, p_receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  if p_receiver_id = v_uid then
    raise exception using errcode = 'P0001', message = 'care_self_receiver';
  end if;
  if exists (
    select 1 from public.care_stops s
    where s.group_id = p_group_id and s.receiver_id = p_receiver_id and s.sender_id = v_uid
  ) then
    raise exception using errcode = 'P0001', message = 'care_stopped';
  end if;
  if exists (
    select 1 from public.care_reminders c
    where c.sender_id = v_uid and c.receiver_id = p_receiver_id and c.status = 'sending'
  ) then
    raise exception using errcode = 'P0001', message = 'care_already_sending';
  end if;

  insert into public.care_reminders
    (group_id, sender_id, receiver_id, message, emoji, repeat_interval_min, max_repeats,
     sent_count, last_sent_at, status, created_at)
  values
    (p_group_id, v_uid, p_receiver_id, p_message, nullif(btrim(p_emoji), ''), p_repeat_interval_min, p_max_repeats,
     1, public.app_now(), 'sending', public.app_now())
  returning id into v_id;

  perform public.care_push_round(v_id);

  return query select v_id, public.care_receiver_unreachable(p_receiver_id);
end
$$;
revoke execute on function public.send_care(uuid, uuid, text, text, int, int) from public, anon;
grant execute on function public.send_care(uuid, uuid, text, text, int, int) to authenticated;

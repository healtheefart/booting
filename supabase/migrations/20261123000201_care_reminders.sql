-- 챙겨주기 알림: 테이블·제약·RLS와 만들기(07-care, ADR-0017). CARE-R1, R6, R7, R10~R12
-- 보호자(sender)가 받는 사람(receiver)에게 정한 간격·횟수로 확인할 때까지 반복 알림을 보낸다.
-- 만들면 pending이고, 받는 사람이 수락해야 active가 된다(수락·그만 받기·확인 RPC는 다음 Task).
-- 모든 푸시는 push_outbox 행으로 넣는다(care_notify). 실제 발송은 M2 send-push가 한다.

-- ─── 테이블 ───────────────────────────────────────────────────────────

create table public.care_reminders (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  -- 1=월 … 7=일(KST 요일). 매일이면 1~7 전부
  days smallint[] not null,
  times time[] not null,
  repeat_interval_min int not null,
  max_repeats int not null,
  message text not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'declined', 'stopped_by_receiver', 'ended')),
  enabled boolean not null default true,
  created_at timestamptz not null default public.app_now(),
  responded_at timestamptz null,
  -- 받지 못할 수 있음 안내(CARE-R13)를 마지막으로 보낸 날. 알림마다 하루 한 번만 보낸다.
  last_warned_on date null,
  constraint care_reminders_interval_check check (repeat_interval_min between 1 and 60),
  constraint care_reminders_repeats_check check (max_repeats between 1 and 10),
  -- 공백만 있는 문구는 받는 사람이 알아볼 수 없다(앱 zod도 trim 뒤 1자 이상)
  constraint care_reminders_message_check check (char_length(message) between 1 and 50 and btrim(message) <> ''),
  constraint care_reminders_not_self_check check (sender_id <> receiver_id),
  constraint care_reminders_days_check
    check (cardinality(days) >= 1 and days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  -- 시각 상한 10개: 수락 뒤 보호자가 시각을 마구 늘려 끌 수 없는 푸시를 쏟아붓지 못하게(보안 검토, 값 확인 필요)
  -- '24:00'은 다음 날 00:00이 돼 고르지 않은 요일에 가고, null 원소는 조용히 건너뛰어지므로 막는다
  constraint care_reminders_times_check check (
    cardinality(times) between 1 and 10
    and array_position(times, null) is null
    and '24:00'::time <> all (times)
  )
);
alter table public.care_reminders enable row level security;
create index care_reminders_sender_idx on public.care_reminders (sender_id);
create index care_reminders_receiver_idx on public.care_reminders (receiver_id);
create index care_reminders_group_idx on public.care_reminders (group_id);

create table public.care_reminder_instances (
  id uuid primary key default gen_random_uuid(),
  reminder_id uuid not null references public.care_reminders (id) on delete cascade,
  scheduled_at timestamptz not null,
  sent_count int not null default 0,
  last_sent_at timestamptz null,
  acknowledged_at timestamptz null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'acknowledged', 'missed', 'canceled')),
  unique (reminder_id, scheduled_at)
);
alter table public.care_reminder_instances enable row level security;
create index care_reminder_instances_status_idx on public.care_reminder_instances (status, scheduled_at);

-- ─── RLS ──────────────────────────────────────────────────────────────
-- delete 정책은 없다(보호자도 지우지 못하고, 끄거나 그룹 이탈로 ended가 된다).

create policy care_reminders_select on public.care_reminders
  for select to authenticated
  using ((select auth.uid()) in (sender_id, receiver_id));

create policy care_reminders_insert on public.care_reminders
  for insert to authenticated
  with check (sender_id = (select auth.uid()));

create policy care_reminders_update on public.care_reminders
  for update to authenticated
  using (sender_id = (select auth.uid()))
  with check (sender_id = (select auth.uid()));

-- 보호자의 일반 수정은 이 6개 컬럼만 된다(프로필과 같은 컬럼 권한 방식). app.care_rpc는 누구나 set_config로 켤 수 있어
-- 보호 컬럼 트리거만으로는 막지 못한다. 트리거는 두 번째 방어로 둔다. RPC는 security definer라 영향이 없다.
revoke update on public.care_reminders from anon, authenticated;
grant update (days, times, repeat_interval_min, max_repeats, message, enabled) on public.care_reminders to authenticated;

-- 인스턴스는 읽기만. 쓰기는 RPC와 care_tick(security definer)만 한다.
create policy care_reminder_instances_select on public.care_reminder_instances
  for select to authenticated
  using (exists (
    select 1 from public.care_reminders r
    where r.id = reminder_id and (select auth.uid()) in (r.sender_id, r.receiver_id)
  ));

-- ─── push_outbox 확장 ─────────────────────────────────────────────────

alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('chat', 'activity', 'nudge', 'media_expiring', 'care_reminder', 'care_request', 'care_status'));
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
revoke execute on function public.claim_push_batch() from public, anon, authenticated;
grant execute on function public.claim_push_batch() to service_role;

-- ─── 헬퍼 함수 ────────────────────────────────────────────────────────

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
create or replace function public.care_blocked(p_receiver uuid, p_sender uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select false
$$;
revoke execute on function public.care_blocked(uuid, uuid) from public, anon, authenticated;

-- 챙겨주기 푸시 1행을 push_outbox에 넣는다. 받는 사람·제목·본문·data를 여기서 계산한다.
-- request는 받는 사람에게, 나머지는 보호자에게 간다. group_id는 알림의 그룹, thread_id는 null.
-- p_instance_id는 지금 쓰지 않는다. 회차별 정보(예: 어느 시각 알림을 확인했는지)를 data에 담을 때를 위해 자리를 남겨 둔다.
create or replace function public.care_notify(p_reminder_id uuid, p_event text, p_instance_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.care_reminders;
  v_sender text;
  v_receiver text;
  v_body text;
begin
  select * into r from public.care_reminders where id = p_reminder_id;
  if not found then
    return;
  end if;
  v_sender := public.nickname_of(r.sender_id);
  v_receiver := public.nickname_of(r.receiver_id);

  if p_event = 'request' then
    if public.care_blocked(r.receiver_id, r.sender_id) then
      return;
    end if;
    insert into public.push_outbox (user_id, group_id, kind, title, body, data)
    values (
      r.receiver_id, r.group_id, 'care_request',
      v_sender || '님의 챙겨주기 요청',
      '''' || r.message || ''' 알림을 받을지 정해 주세요',
      jsonb_build_object('kind', 'care_request', 'reminderId', r.id)
    );
    return;
  end if;

  v_body := case p_event
    when 'accepted' then v_receiver || '님이 ''' || r.message || ''' 알림을 수락했어요'
    when 'declined' then v_receiver || '님이 ''' || r.message || ''' 알림을 거절했어요'
    when 'stopped' then v_receiver || '님이 ''' || r.message || ''' 알림을 그만 받기로 했어요'
    when 'acknowledged' then v_receiver || '님이 ''' || r.message || '''를 확인했어요'
    when 'missed' then v_receiver || '님이 ''' || r.message || '''를 확인하지 않았어요'
    when 'unreachable' then v_receiver || '님이 알림을 받지 못할 수 있어요'
  end;
  if v_body is null then
    raise exception 'unknown care event: %', p_event;
  end if;

  insert into public.push_outbox (user_id, group_id, kind, title, body, data)
  values (
    r.sender_id, r.group_id, 'care_status', '챙겨주기', v_body,
    jsonb_build_object('kind', 'care_status', 'reminderId', r.id, 'groupId', r.group_id)
  );
end
$$;
revoke execute on function public.care_notify(uuid, text, uuid) from public, anon, authenticated;

-- ─── 트리거 ───────────────────────────────────────────────────────────

-- 만들 때: 보낸 사람은 로그인한 본인, 둘 다 현재 멤버, 자기 자신 금지, status는 항상 pending(CARE-R1)
create or replace function public.care_reminders_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 앱(로그인 사용자)이 만들 때는 sender_id가 반드시 본인이어야 한다. 서버 연결(uid 없음)은 그대로 둔다.
  if auth.uid() is not null and new.sender_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'care_sender_mismatch';
  end if;
  if new.sender_id = new.receiver_id then
    raise exception using errcode = 'P0001', message = 'care_self_receiver';
  end if;
  if not (public.is_active_member(new.group_id, new.sender_id)
          and public.is_active_member(new.group_id, new.receiver_id)) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  new.status := 'pending';
  new.created_at := public.app_now();
  new.responded_at := null;
  new.last_warned_on := null;
  return new;
end
$$;
revoke execute on function public.care_reminders_before_insert() from public, anon, authenticated;

create trigger care_reminders_before_insert
before insert on public.care_reminders
for each row execute function public.care_reminders_before_insert();

-- 만든 뒤 받는 사람에게 수락 요청 푸시(care_notify는 내부 함수라 definer로 부른다)
create or replace function public.care_reminders_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.care_notify(new.id, 'request');
  return null;
end
$$;
revoke execute on function public.care_reminders_after_insert() from public, anon, authenticated;

create trigger care_reminders_after_insert
after insert on public.care_reminders
for each row execute function public.care_reminders_after_insert();

-- 일반 update로는 시각·간격·문구·enabled만 바꾼다. 나머지는 RPC가 set_config('app.care_rpc','on',true)로 연다.
-- 끝난 알림(declined·stopped_by_receiver·ended)은 이력이라 일반 update로 고치지 못한다.
create or replace function public.care_reminders_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.care_rpc', true), '') = 'on' then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.group_id is distinct from old.group_id
     or new.sender_id is distinct from old.sender_id
     or new.receiver_id is distinct from old.receiver_id
     or new.status is distinct from old.status
     or new.created_at is distinct from old.created_at
     or new.responded_at is distinct from old.responded_at
     or new.last_warned_on is distinct from old.last_warned_on then
    raise exception using errcode = '42501', message = 'care_protected_column';
  end if;
  if old.status not in ('pending', 'active') then
    raise exception using errcode = 'P0001', message = 'care_not_active';
  end if;
  return new;
end
$$;
revoke execute on function public.care_reminders_before_update() from public, anon, authenticated;

create trigger care_reminders_before_update
before update on public.care_reminders
for each row execute function public.care_reminders_before_update();

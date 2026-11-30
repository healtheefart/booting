-- 차단(08-social, M5 Task 5, ADR-0013). SOC-R6, R10, R12
-- 차단은 한 방향이다. 차단한 사람의 조회(RLS·RPC)에서만 상대를 거르고, 차단당한 사람과 제3자의 결과는 바꾸지 않는다.
--   기록(records RLS → day_reel·진행률 자동 반영), challenge_progress(행 제외), 댓글(comments RLS): 상대를 뺀다.
--   채팅: 행을 빼지 않고 view chat_messages의 is_blocked_sender로 알려 준다(대화 순서 유지). 앱이 접어서 그린다.
--   푸시: 받는 사람을 정하는 SQL에서 거른다(push_outbox에 보낸 사람 열이 없어 send-push에서는 거를 수 없다).
--     채팅·활동 소식(messages_after_insert_push), 찌르기(send_nudge), 챙겨주기(care_blocked → care_push_round).
--   차단당한 사람에게는 어떤 표시도 하지 않는다. 찌르기는 성공처럼 끝나고(nudges 행은 넣어 쿨다운 유지) 알림만 안 간다.
-- 이미 적용된 마이그레이션은 고치지 않고 여기서 정책·함수를 다시 만든다. 다시 만든 함수는 원래 권한을 그대로 다시 적는다.

-- ─── 표 ───────────────────────────────────────────────────────────────

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default public.app_now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self_check check (blocker_id <> blocked_id)
);
alter table public.blocks enable row level security;
create index blocks_blocked_idx on public.blocks (blocked_id);

-- 본인이 한 차단만 본다(차단당한 사람은 자기가 차단당한 것을 알 수 없다). 넣기는 block_user RPC로만.
create policy blocks_select on public.blocks
for select to authenticated
using (blocker_id = (select auth.uid()));

create policy blocks_delete on public.blocks
for delete to authenticated
using (blocker_id = (select auth.uid()));

revoke insert, update on public.blocks from anon, authenticated;
revoke all on public.blocks from anon;

-- ─── 판정 함수 ────────────────────────────────────────────────────────

-- 내가(auth.uid()) p_user_id를 차단했는가. RLS 정책과 view가 쓴다. null이면 false(시스템 메시지, 탈퇴한 작성자).
create or replace function public.is_blocked_by_me(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and p_user_id is not null and exists (
    select 1 from public.blocks b
    where b.blocker_id = auth.uid() and b.blocked_id = p_user_id
  )
$$;
revoke execute on function public.is_blocked_by_me(uuid) from public, anon;
grant execute on function public.is_blocked_by_me(uuid) to authenticated;

-- p_blocker가 p_blocked를 차단했는가. 푸시 받는 사람 계산 등 내부·service_role용(남의 차단 여부를 앱이 묻지 못하게).
create or replace function public.has_blocked(p_blocker uuid, p_blocked uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_blocker is not null and p_blocked is not null and exists (
    select 1 from public.blocks b
    where b.blocker_id = p_blocker and b.blocked_id = p_blocked
  )
$$;
revoke execute on function public.has_blocked(uuid, uuid) from public, anon, authenticated;
grant execute on function public.has_blocked(uuid, uuid) to service_role;

-- 활동 소식(기록 알림, sender_id 없음)의 기록 주인을 내가 차단했는가. chat_messages가 쓴다.
-- records RLS가 차단한 사람의 기록을 숨기므로 invoker로는 주인을 찾을 수 없어 definer로 본다. 참·거짓만 돌려준다.
-- 호출자가 그 기록 그룹의 현재 멤버일 때만 true다(SOC-R4: 다른 그룹 기록의 주인을 알아내지 못하게).
create or replace function public.is_blocked_record_owner(p_record_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and p_record_id is not null and exists (
    select 1
    from public.records r
    join public.blocks b on b.blocked_id = r.user_id and b.blocker_id = auth.uid()
    where r.id = p_record_id
      and public.is_group_member(public.group_of_challenge(r.challenge_id))
  )
$$;
revoke execute on function public.is_blocked_record_owner(uuid) from public, anon;
grant execute on function public.is_blocked_record_owner(uuid) to authenticated;

-- ─── RPC ──────────────────────────────────────────────────────────────

-- 차단한다. 이미 차단했으면 아무것도 하지 않는다. 지금 속한 그룹에 상대가 있거나 있었어야 한다(shares_group_with).
create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_user_id = v_uid then
    raise exception using errcode = 'P0001', message = 'block_self';
  end if;
  if p_user_id is null or not public.shares_group_with(p_user_id) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
  insert into public.blocks (blocker_id, blocked_id)
  values (v_uid, p_user_id)
  on conflict (blocker_id, blocked_id) do nothing;
end
$$;
revoke execute on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

-- 차단을 푼다. 차단하지 않았으면 아무것도 하지 않는다.
create or replace function public.unblock_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  delete from public.blocks b where b.blocker_id = v_uid and b.blocked_id = p_user_id;
end
$$;
revoke execute on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

-- 내 차단 목록(설정 화면). 같은 그룹을 나간 뒤에도 해제할 수 있게 프로필은 definer로 읽는다. 내 행만 돌려준다.
create or replace function public.my_blocks()
returns table (user_id uuid, nickname text, avatar_url text, blocked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.blocked_id, p.nickname, p.avatar_url, b.created_at
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc, b.blocked_id
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- ─── 조회 거르기 ──────────────────────────────────────────────────────

-- 기록: 같은 그룹 멤버(REC-R11) + 내가 차단한 사람의 기록 제외(SOC-R6, R12). day_reel·progress_row는 invoker라 따라온다.
drop policy records_select on public.records;
create policy records_select on public.records
for select to authenticated
using (
  public.is_group_member(public.group_of_challenge(challenge_id))
  and not public.is_blocked_by_me(user_id)
);

-- 댓글: 지운 댓글과 내가 차단한 사람의 댓글은 보이지 않는다(SOC-R2, R12). 탈퇴한 작성자(user_id null)는 그대로.
drop policy comments_select on public.comments;
create policy comments_select on public.comments
for select to authenticated
using (
  public.is_group_member(group_id)
  and deleted_at is null
  and not public.is_blocked_by_me(user_id)
);

-- 진행률: 내가 차단한 참여자 행을 뺀다(SOC-R12). 나머지는 20261123000005와 같다.
create or replace function public.challenge_progress(p_challenge_id uuid)
returns table (user_id uuid, days int, streak int, rate numeric, spent numeric, remaining numeric, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select cp.user_id, pr.days, pr.streak, pr.rate, pr.spent, pr.remaining, pr.total
  from public.challenge_participants_public cp
  cross join lateral public.progress_row(cp.challenge_id, cp.user_id) pr
  where cp.challenge_id = p_challenge_id
    and not public.is_blocked_by_me(cp.user_id)
  order by cp.joined_at, cp.user_id
$$;
revoke execute on function public.challenge_progress(uuid) from public, anon;
grant execute on function public.challenge_progress(uuid) to authenticated;

-- 채팅 조회용 view. messages RLS(같은 그룹 멤버)를 그대로 따르고(security_invoker), 행은 빼지 않는다.
-- is_blocked_sender: 보낸 사람, 또는 활동 소식이면 그 기록의 주인을 내가 차단했는가(SOC-R12). Realtime은 messages를 구독한다.
create view public.chat_messages
with (security_invoker = true)
as
select m.*,
       (
         public.is_blocked_by_me(m.sender_id)
         or (m.type = 'system' and m.system_kind = 'activity' and m.ref_type = 'record'
             and public.is_blocked_record_owner(m.ref_id))
       ) as is_blocked_sender
from public.messages m;
revoke all on public.chat_messages from public, anon, authenticated;
grant select on public.chat_messages to authenticated;

-- ─── 푸시 거르기 ──────────────────────────────────────────────────────

-- 채팅·활동 소식 푸시: 받는 사람이 보낸 사람(활동 소식은 기록 주인)을 차단했으면 넣지 않는다(SOC-R6).
-- 나머지는 20261123000108과 같다.
create or replace function public.messages_after_insert_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_name text;
  v_record_user uuid;
  v_challenge uuid;
  v_day_key date;
  v_nick text;
begin
  select g.name into v_group_name from public.groups g where g.id = new.group_id;

  if new.type = 'text' then
    v_nick := public.nickname_of(new.sender_id);
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
    select m.user_id, new.group_id, 'chat', new.id, v_group_name,
           v_nick || ': ' || public.push_preview(new.body),
           jsonb_build_object('kind', 'chat', 'groupId', new.group_id),
           'group:' || new.group_id
    from public.group_members m
    where m.group_id = new.group_id
      and m.left_at is null
      and not m.chat_muted
      and m.user_id is distinct from new.sender_id
      and not public.has_blocked(m.user_id, new.sender_id);

  elsif new.type = 'system' and new.system_kind = 'activity' and new.ref_type = 'record' then
    select r.user_id, r.challenge_id, r.day_key into v_record_user, v_challenge, v_day_key
    from public.records r where r.id = new.ref_id;
    if v_record_user is null then
      return null;
    end if;
    v_nick := public.nickname_of(v_record_user);
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
    select m.user_id, new.group_id, 'activity', new.id, v_group_name,
           v_nick || '님이 ''' || public.receiver_title(v_challenge, m.user_id) || ''' 기록을 남겼어요',
           jsonb_build_object(
             'kind', 'activity', 'groupId', new.group_id, 'messageId', new.id,
             'challengeId', v_challenge, 'userId', v_record_user, 'dayKey', v_day_key
           ),
           'group:' || new.group_id
    from public.group_members m
    where m.group_id = new.group_id
      and m.left_at is null
      and not m.chat_muted
      and m.user_id <> v_record_user
      and not public.has_blocked(m.user_id, v_record_user);
  end if;
  return null;
end
$$;
revoke execute on function public.messages_after_insert_push() from public, anon, authenticated;

-- 찌르기: 8단계(M5) — 받는 사람이 보낸 사람을 차단했으면 오류 없이 끝내고 push_outbox만 넣지 않는다
-- (결정 M5-Q2 #19, #86). nudges 행은 넣어 쿨다운(nudge_cooldown)과 nudge_targets가 차단 전과 같게 한다.
-- 1~7단계는 20261123000104와 같다.
create or replace function public.send_nudge(p_challenge_id uuid, p_to_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := public.app_now();
  v_today date := public.current_day_key();
  v_c public.challenges%rowtype;
  v_last timestamptz;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  -- 같은 (보낸 사람, 받는 사람)의 동시 요청을 줄 세운다(1시간 1회 판정).
  perform pg_advisory_xact_lock(hashtext('nudge:' || v_uid::text || ':' || coalesce(p_to_user_id::text, '')));

  select * into v_c from public.challenges c where c.id = p_challenge_id;

  -- 1. 보낸 사람이 현재 멤버이자 참여자
  if not found or not public.is_current_participant(p_challenge_id, v_uid) then
    raise exception using errcode = 'P0001', message = 'not_participant';
  end if;
  -- 2. 자기 자신은 안 됨
  if p_to_user_id = v_uid then
    raise exception using errcode = 'P0001', message = 'nudge_self';
  end if;
  -- 3. 받는 사람이 현재 멤버이자 참여자
  if p_to_user_id is null or not public.is_current_participant(p_challenge_id, p_to_user_id) then
    raise exception using errcode = 'P0001', message = 'not_participant';
  end if;
  -- 4. 예산형은 찌르지 않음
  if v_c.type = 'budget' then
    raise exception using errcode = 'P0001', message = 'nudge_budget';
  end if;
  -- 5. 기간 안(#4: 시작 전·종료 후 거부)
  if v_today < v_c.start_date or v_today > v_c.end_date then
    raise exception using errcode = 'P0001', message = 'challenge_not_active';
  end if;
  -- 6. 받는 사람이 오늘 이 챌린지에 아직 기록하지 않음
  if exists (
    select 1 from public.records r
    where r.challenge_id = p_challenge_id and r.user_id = p_to_user_id and r.day_key = v_today
  ) then
    raise exception using errcode = 'P0001', message = 'already_recorded';
  end if;
  -- 7. 같은 (보낸 사람, 받는 사람)은 챌린지와 관계없이 1시간에 1회(60분 정각 허용). detail = 남은 초
  select max(n.created_at) into v_last
  from public.nudges n
  where n.from_user_id = v_uid and n.to_user_id = p_to_user_id;
  if v_last is not null and v_last > v_now - interval '1 hour' then
    raise exception using errcode = 'P0001', message = 'nudge_cooldown',
      detail = ceil(extract(epoch from (v_last + interval '1 hour' - v_now)))::bigint::text;
  end if;

  insert into public.nudges (from_user_id, to_user_id, challenge_id, created_at)
  values (v_uid, p_to_user_id, p_challenge_id, v_now);

  -- 8. 받는 사람이 보낸 사람을 차단했으면 알림만 보내지 않는다(보낸 사람에게는 성공과 같다)
  if public.has_blocked(p_to_user_id, v_uid) then
    return;
  end if;

  insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
  select p_to_user_id, v_c.group_id, 'nudge', null, g.name,
         public.nickname_of(v_uid) || '님이 ''' || public.receiver_title(p_challenge_id, p_to_user_id) || ''' 기록을 기다려요',
         jsonb_build_object('kind', 'nudge', 'challengeId', p_challenge_id, 'groupId', v_c.group_id),
         null
  from public.groups g
  where g.id = v_c.group_id;
end
$$;
revoke execute on function public.send_nudge(uuid, uuid) from public, anon;
grant execute on function public.send_nudge(uuid, uuid) to authenticated;

-- 챙겨주기: 받는 사람이 보호자를 차단했는가(M3의 자리 함수를 blocks 조회로 바꾼다, #28).
-- care_push_round 한 곳에서만 읽어 첫 알림과 다시 알리기 푸시를 함께 막는다. 회차·미확인 전이·보호자 통보는
-- care_dispatch_due·care_mark_missed가 차단과 상관없이 같게 진행한다(#29, 보호자 목록에 차단이 드러나지 않음).
-- security definer가 아니다(07-care 설계). 실행 권한은 그대로 회수한다(#28).
create or replace function public.care_blocked(p_receiver uuid, p_sender uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where b.blocker_id = p_receiver and b.blocked_id = p_sender
  )
$$;
revoke execute on function public.care_blocked(uuid, uuid) from public, anon, authenticated;

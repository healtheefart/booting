-- 찌르기(08-social). SOC-R3, R4, R10, R11, CHAT-R10
-- 오늘 아직 기록하지 않은 참여자에게 기록을 재촉하는 푸시. 같은 (보낸 사람, 받는 사람)은 1시간에 1회.
-- 푸시는 push_outbox(kind 'nudge')를 거친다. chat_muted는 보지 않는다(채팅 알림 끄기로 막지 않음).
-- 받는 사람이 보낸 사람을 차단했는지 검사(단계 8)는 M5(SOC-R6, R12)가 더한다.

create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references public.profiles (id) on delete cascade,
  to_user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  created_at timestamptz not null default public.app_now()
);
alter table public.nudges enable row level security;
create index nudges_from_to_created_idx on public.nudges (from_user_id, to_user_id, created_at desc);

-- 보낸 사람과 받는 사람만 본다. insert·update·delete 정책은 없다(send_nudge로만).
create policy nudges_select on public.nudges
for select to authenticated
using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));

-- uid가 그 챌린지의 참여자이고 챌린지 그룹의 현재 멤버인가(내부용)
create or replace function public.is_current_participant(p_challenge_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.challenge_participants cp
    join public.challenges c on c.id = cp.challenge_id
    join public.group_members gm on gm.group_id = c.group_id and gm.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id and cp.user_id = p_user_id and gm.left_at is null
  )
$$;
revoke execute on function public.is_current_participant(uuid, uuid) from public, anon, authenticated;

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

-- 찌르기 버튼 상태용: 나를 뺀 현재 참여자, 오늘 기록 여부, 내가 그 사람을 다시 찌를 수 있는 시각(지났으면 null).
-- invoker라 RLS를 따른다. 참여자는 멤버만 보이는 challenge_participants_public으로 읽는다
-- (challenge_participants는 본인 행만 보임). 현재 멤버가 아니면 0행이다. custom_title은 돌려주지 않는다.
create or replace function public.nudge_targets(p_challenge_id uuid)
returns table (user_id uuid, recorded_today boolean, cooldown_until timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select cp.user_id,
         exists (
           select 1 from public.records r
           where r.challenge_id = cp.challenge_id and r.user_id = cp.user_id
             and r.day_key = public.current_day_key()
         ) as recorded_today,
         (
           select nullif(greatest(max(n.created_at) + interval '1 hour', public.app_now()), public.app_now())
           from public.nudges n
           where n.from_user_id = (select auth.uid()) and n.to_user_id = cp.user_id
         ) as cooldown_until
  from public.challenge_participants_public cp
  join public.challenges c on c.id = cp.challenge_id
  where cp.challenge_id = p_challenge_id
    and cp.user_id <> (select auth.uid())
    and public.is_group_member(c.group_id)
    and exists (
      select 1 from public.group_members gm
      where gm.group_id = c.group_id and gm.user_id = cp.user_id and gm.left_at is null
    )
$$;
revoke execute on function public.nudge_targets(uuid) from public, anon;
grant execute on function public.nudge_targets(uuid) to authenticated;

-- 챌린지 알림(04-challenges CHL-R19~R21, R23). M8 Task 5, ADR-0033
-- 표: challenge_alarms(알림), challenge_alarm_runs(사람·알림·day_key마다 한 회차). challenges에 다시 알림 설정 두 칸.
-- 쓰기는 RPC(set_challenge_alarms, dismiss_challenge_alarm)와 예약 작업(challenge_alarm_tick, 1분마다)으로만 한다.
-- 기준 정의: push_outbox_kind_check·register_cron_jobs는 20261123000801, messages.system_kind check는 20261123000003.

-- ─── 다시 알림 설정(CHL-R19) ──────────────────────────────────────────

-- 끔(둘 다 null) 또는 간격 10·20·30·60분과 첫 알림 뒤 횟수 1~3번.
alter table public.challenges
  add column alarm_repeat_interval_min int null check (alarm_repeat_interval_min in (10, 20, 30, 60)),
  add column alarm_repeat_count int null check (alarm_repeat_count between 1 and 3),
  add constraint challenges_alarm_repeat_pair
    check ((alarm_repeat_interval_min is null) = (alarm_repeat_count is null));

-- ─── challenge_alarms ─────────────────────────────────────────────────

-- 요일 배열이 1~7개이고, 각 값이 1(월)~7(일)이며, 중복이 없는가(check 제약용)
create or replace function public.alarm_weekdays_valid(p smallint[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and coalesce(array_length(p, 1), 0) between 1 and 7
     and array_ndims(p) = 1
     and not exists (select 1 from unnest(p) d where d is null or d < 1 or d > 7)
     and (select count(distinct d) from unnest(p) d) = array_length(p, 1)
$$;
revoke execute on function public.alarm_weekdays_valid(smallint[]) from public, anon, authenticated;

create table public.challenge_alarms (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  weekdays smallint[] not null check (public.alarm_weekdays_valid(weekdays)),
  -- KST 벽시계 시각, 분 단위. time은 24:00을 받으므로 따로 거부한다.
  at_time time not null check (extract(second from at_time) = 0 and at_time < '24:00'),
  -- 늦은 tick이 이 행을 넣기 전 분의 알림을 보내지 않게 쓴다(challenge_alarm_tick)
  created_at timestamptz not null default public.app_now()
);
alter table public.challenge_alarms enable row level security;
create index challenge_alarms_challenge_idx on public.challenge_alarms (challenge_id);
create index challenge_alarms_at_time_idx on public.challenge_alarms (at_time);

-- 챌린지당 3개, 같은 챌린지에서 요일이 겹치고 시각이 같은 알림 거부(CHL-R19). 챌린지 행을 잠가 동시 쓰기를 줄 세운다.
create or replace function public.challenge_alarms_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.challenges c where c.id = new.challenge_id for update;
  if (
    select count(*) from public.challenge_alarms a
    where a.challenge_id = new.challenge_id and a.id <> new.id
  ) >= 3 then
    raise exception using errcode = 'P0001', message = 'alarm_limit_reached';
  end if;
  if exists (
    select 1 from public.challenge_alarms a
    where a.challenge_id = new.challenge_id and a.id <> new.id
      and a.at_time = new.at_time and a.weekdays && new.weekdays
  ) then
    raise exception using errcode = 'P0001', message = 'alarm_overlap';
  end if;
  return new;
end
$$;
revoke execute on function public.challenge_alarms_rules() from public, anon, authenticated;

create trigger challenge_alarms_rules
before insert or update on public.challenge_alarms
for each row execute function public.challenge_alarms_rules();

-- 읽기는 그 챌린지 그룹의 현재 멤버만. 쓰기 정책·권한은 두지 않는다(set_challenge_alarms만 쓴다).
revoke all on public.challenge_alarms from anon, authenticated;
grant select on public.challenge_alarms to authenticated;
create policy challenge_alarms_select on public.challenge_alarms
for select to authenticated
using (public.is_group_member(public.group_of_challenge(challenge_id)));

-- ─── challenge_alarm_runs ─────────────────────────────────────────────

-- 한 사람·한 알림·한 day_key의 회차. 첫 알림을 보낼 때 만든다(sent_count = 1).
-- next_at: 다음 다시 알림 시각(없으면 null). stopped: 멈춘 까닭(null이면 진행 중).
-- (alarm_id, user_id, day_key) 유일 제약으로 같은 회차 첫 알림은 한 번만 들어간다(CHL-R20).
create table public.challenge_alarm_runs (
  id uuid primary key default gen_random_uuid(),
  alarm_id uuid not null references public.challenge_alarms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day_key date not null,
  sent_count int not null check (sent_count >= 1),
  next_at timestamptz null,
  stopped text null check (stopped in ('recorded', 'dismissed', 'changed', 'done')),
  created_at timestamptz not null default now(),
  unique (alarm_id, user_id, day_key)
);
alter table public.challenge_alarm_runs enable row level security;
create index challenge_alarm_runs_due_idx on public.challenge_alarm_runs (next_at) where stopped is null;
create index challenge_alarm_runs_user_idx on public.challenge_alarm_runs (user_id, day_key) where stopped is null;

-- 읽기는 본인 행만. 쓰기 정책·권한은 두지 않는다.
revoke all on public.challenge_alarm_runs from anon, authenticated;
grant select on public.challenge_alarm_runs to authenticated;
create policy challenge_alarm_runs_select on public.challenge_alarm_runs
for select to authenticated
using (user_id = (select auth.uid()));

-- ─── 푸시 종류, 안내 메시지 종류 ──────────────────────────────────────

alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('chat', 'activity', 'media_expiring', 'report', 'challenge_alarm'));

-- 20261123000003의 인라인 check(이름 자동: messages_system_kind_check)에 알림 바꿈 안내를 더한다.
-- messages_after_insert_push(최신 20261123000803)는 system 메시지 중 activity만 푸시하므로 alarm_changed는 푸시가 없다(CHAT-R15).
alter table public.messages drop constraint messages_system_kind_check;
alter table public.messages add constraint messages_system_kind_check
  check (system_kind in ('activity', 'notice', 'alarm_changed'));

-- ─── 판정 함수(내부용) ────────────────────────────────────────────────

-- p_at에 그 사람이 그 챌린지 기록 제한(CHL-R5)을 다 채워 지금 기록할 수 없는가.
-- records_before_insert(20261123000005)의 제한 규칙과 같다: per_day면 그 day_key 기록 수 ≥ value,
-- interval이면 p_at ± value시간 안에 기록이 있음, 시스템 상한은 하루 30개.
create or replace function public.record_limit_full(p_challenge_id uuid, p_user_id uuid, p_at timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit jsonb;
  v_value int;
  v_count int;
begin
  select c.record_limit into v_limit from public.challenges c where c.id = p_challenge_id;
  v_value := (v_limit ->> 'value')::int;

  select count(*) into v_count
  from public.records r
  where r.challenge_id = p_challenge_id and r.user_id = p_user_id and r.day_key = public.day_key_of(p_at);

  if v_count >= 30 then
    return true;
  end if;
  if v_limit ->> 'mode' = 'per_day' and v_count >= v_value then
    return true;
  end if;
  if v_limit ->> 'mode' = 'interval' and exists (
    select 1 from public.records r
    where r.challenge_id = p_challenge_id and r.user_id = p_user_id
      and r.captured_at > p_at - make_interval(hours => v_value)
      and r.captured_at < p_at + make_interval(hours => v_value)
  ) then
    return true;
  end if;
  return false;
end
$$;
revoke execute on function public.record_limit_full(uuid, uuid, timestamptz) from public, anon, authenticated;

-- 그 사람에게 그 day_key 챌린지 알림을 보내도 되는가(CHL-R20 "보내지 않는 사람"). null이면 보낸다.
-- 'recorded': 그 day_key에 이미 기록함. 'skip': 그 밖의 까닭(참여자·현재 멤버 아님, 시작 전·끝남, 챌린지 알림 끔, 기록 제한 다 참).
create or replace function public.challenge_alarm_block(p_challenge_id uuid, p_user_id uuid, p_day_key date, p_now timestamptz)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.challenges%rowtype;
begin
  select * into v_c from public.challenges c where c.id = p_challenge_id;
  if not found then
    return 'skip';
  end if;
  -- 현재 참여자이면서 그 그룹 현재 멤버(나가기·내보내기는 참여 행을 지우지 않는다)
  if not exists (
    select 1 from public.challenge_participants cp
    join public.group_members gm on gm.group_id = v_c.group_id and gm.user_id = cp.user_id and gm.left_at is null
    where cp.challenge_id = p_challenge_id and cp.user_id = p_user_id
  ) then
    return 'skip';
  end if;
  if p_day_key < v_c.start_date or p_day_key > v_c.end_date or public.day_key_of(p_now) > v_c.end_date then
    return 'skip';
  end if;
  if exists (
    select 1 from public.records r
    where r.challenge_id = p_challenge_id and r.user_id = p_user_id and r.day_key = p_day_key
  ) then
    return 'recorded';
  end if;
  if not public.push_allowed(p_user_id, 'challenge_alarm') then
    return 'skip';
  end if;
  if public.record_limit_full(p_challenge_id, p_user_id, p_now) then
    return 'skip';
  end if;
  return null;
end
$$;
revoke execute on function public.challenge_alarm_block(uuid, uuid, date, timestamptz) from public, anon, authenticated;

-- 회차 하나의 푸시를 넣는다. 제목은 그룹 이름(1대1 방은 상대 닉네임), 본문은 받는 사람의 내 제목 우선(CHL-R20).
create or replace function public.challenge_alarm_push(p_run_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id, category_id)
  select r.user_id, c.group_id, 'challenge_alarm', null,
         coalesce(
           g.name,
           (select public.nickname_of(case when d.user_low = r.user_id then d.user_high else d.user_low end)
              from public.direct_rooms d where d.group_id = g.id),
           ''
         ),
         '''' || public.receiver_title(c.id, r.user_id) || ''' 기록할 시간이에요',
         jsonb_build_object('kind', 'challenge_alarm', 'runId', r.id, 'challengeId', c.id, 'groupId', c.group_id),
         'group:' || c.group_id,
         'challenge_alarm'
  from public.challenge_alarm_runs r
  join public.challenge_alarms a on a.id = r.alarm_id
  join public.challenges c on c.id = a.challenge_id
  join public.groups g on g.id = c.group_id
  where r.id = p_run_id
$$;
revoke execute on function public.challenge_alarm_push(uuid) from public, anon, authenticated;

-- ─── 알림 바꾸기(CHL-R19, R23) ────────────────────────────────────────

-- p_alarms: [{ "weekdays": [1..7], "time": "HH:MM" }, ...] (최대 3개, 빈 배열이면 모두 끔).
-- 권한은 can_manage_challenge와 같다(현재 멤버이면서 만든 사람이거나 owner). 끝난 챌린지는 바꾸지 않는다.
-- 이전 설정(알림 목록의 요일·시각, 다시 알림 간격·횟수)과 같으면 아무것도 하지 않는다(목록 순서·요일 순서는 보지 않는다).
-- 다르면 전부 바꿔 쓴다: 진행 중 회차는 changed로 멈추고, 새 목록에 없는 알림은 지우고(그 회차도 cascade로 지워짐), 같은 알림은 남긴다.
-- 안내 메시지: 만든 사람 말고 참여자(그 그룹 현재 멤버)가 없으면 남기지 않는다(알릴 사람이 없다).
--   챌린지를 만든 직후 같은 RPC로 처음 정할 때는 참여자가 아직 없으므로 안내 메시지가 생기지 않는다.
create or replace function public.set_challenge_alarms(
  p_challenge_id uuid,
  p_alarms jsonb,
  p_repeat_interval_min int,
  p_repeat_count int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.challenges%rowtype;
  v_new jsonb;
  v_old_keys text[];
  v_new_keys text[];
  v_item jsonb;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  select * into v_c from public.challenges where id = p_challenge_id for update;
  if not found or not public.can_manage_challenge(p_challenge_id) then
    raise exception using errcode = 'P0001', message = 'not_allowed';
  end if;
  if public.current_day_key() > v_c.end_date then
    raise exception using errcode = 'P0001', message = 'challenge_ended';
  end if;

  if p_alarms is null or jsonb_typeof(p_alarms) <> 'array' then
    raise exception using errcode = 'P0001', message = 'invalid_alarms';
  end if;
  for v_item in select e from jsonb_array_elements(p_alarms) e loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'weekdays') is distinct from 'array'
       or jsonb_typeof(v_item -> 'time') is distinct from 'string'
       or exists (select 1 from jsonb_array_elements(v_item -> 'weekdays') d where jsonb_typeof(d) <> 'number')
    then
      raise exception using errcode = 'P0001', message = 'invalid_alarms';
    end if;
  end loop;

  -- 요일은 정렬해 둔다(같은 알림 비교용). 중복은 그대로 두어 check가 거부하게 한다.
  select coalesce(jsonb_agg(jsonb_build_object(
           'weekdays', (select coalesce(jsonb_agg(d::smallint order by d::smallint), '[]'::jsonb)
                          from jsonb_array_elements_text(e -> 'weekdays') d),
           'at_time', (e ->> 'time')::time
         )), '[]'::jsonb)
    into v_new
  from jsonb_array_elements(p_alarms) e;

  -- 같은 설정이면 끝(회차 멈춤·안내 메시지 없음). 알림마다 '정렬한 요일@시각' 열쇠를 만들어 정렬한 배열로 비교한다.
  -- 새 목록의 중복은 그대로 남겨 비교가 달라지게 하고, 아래에서 거부되게 한다.
  select coalesce(array_agg(k order by k), '{}')
    into v_old_keys
  from (
    select (select string_agg(d::text, ',' order by d) from unnest(a.weekdays) d) || '@' || a.at_time::text as k
    from public.challenge_alarms a
    where a.challenge_id = p_challenge_id
  ) o;
  select coalesce(array_agg(k order by k), '{}')
    into v_new_keys
  from (
    select (select string_agg(x, ',' order by x::smallint) from jsonb_array_elements_text(n -> 'weekdays') x)
           || '@' || (n ->> 'at_time') as k
    from jsonb_array_elements(v_new) n
  ) o;
  if v_old_keys = v_new_keys
     and v_c.alarm_repeat_interval_min is not distinct from p_repeat_interval_min
     and v_c.alarm_repeat_count is not distinct from p_repeat_count
  then
    return;
  end if;

  -- 진행 중 회차를 멈춘다(CHL-R23). 다음 알림부터 새 설정을 쓴다.
  update public.challenge_alarm_runs r
     set stopped = 'changed', next_at = null
   where r.stopped is null
     and r.alarm_id in (select a.id from public.challenge_alarms a where a.challenge_id = p_challenge_id);

  delete from public.challenge_alarms a
   where a.challenge_id = p_challenge_id
     and not exists (
       select 1 from jsonb_array_elements(v_new) n
       where (n ->> 'at_time')::time = a.at_time
         and array(select x::smallint from jsonb_array_elements_text(n -> 'weekdays') x) = a.weekdays
     );

  insert into public.challenge_alarms (challenge_id, weekdays, at_time)
  select p_challenge_id,
         array(select x::smallint from jsonb_array_elements_text(n -> 'weekdays') x),
         (n ->> 'at_time')::time
  from jsonb_array_elements(v_new) with ordinality as t(n, i)
  where not exists (
    select 1 from public.challenge_alarms a
    where a.challenge_id = p_challenge_id
      and a.at_time = (n ->> 'at_time')::time
      and a.weekdays = array(select x::smallint from jsonb_array_elements_text(n -> 'weekdays') x)
  )
  order by i;

  -- 같은 알림이 목록에 두 번 있으면 위에서 하나만 들어가므로 따로 거부한다
  if jsonb_array_length(v_new) <> (select count(*) from public.challenge_alarms a where a.challenge_id = p_challenge_id) then
    raise exception using errcode = 'P0001', message = 'alarm_overlap';
  end if;

  update public.challenges
     set alarm_repeat_interval_min = p_repeat_interval_min,
         alarm_repeat_count = p_repeat_count
   where id = p_challenge_id;

  -- 안내 메시지(푸시 없음). 제목은 기본 제목(challenges.title)이다(바꾼 사람의 내 제목이 아님).
  -- 만든 사람이 아닌 참여자 가운데 그 그룹 현재 멤버가 있을 때만 남긴다(결정 B).
  if exists (
    select 1 from public.challenge_participants cp
    join public.group_members gm on gm.group_id = v_c.group_id and gm.user_id = cp.user_id and gm.left_at is null
    where cp.challenge_id = p_challenge_id
      and cp.user_id is distinct from v_c.created_by
  ) then
    perform public.post_system_message(
      v_c.group_id,
      '''' || v_c.title || ''' 알림이 바뀌었어요',
      'challenge', p_challenge_id, 'alarm_changed'
    );
  end if;
end
$$;
revoke execute on function public.set_challenge_alarms(uuid, jsonb, int, int) from public, anon;
grant execute on function public.set_challenge_alarms(uuid, jsonb, int, int) to authenticated;

-- ─── 무시(CHL-R21, R22) ───────────────────────────────────────────────

-- 본인 회차만 멈춘다. 남의 회차·없는 회차·이미 멈춘 회차는 아무것도 하지 않는다(무시 대기열이 다시 보내지 않게 성공으로 끝낸다).
create or replace function public.dismiss_challenge_alarm(p_run_id uuid)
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
  update public.challenge_alarm_runs
     set stopped = 'dismissed', next_at = null
   where id = p_run_id and user_id = v_uid and stopped is null;
end
$$;
revoke execute on function public.dismiss_challenge_alarm(uuid) from public, anon;
grant execute on function public.dismiss_challenge_alarm(uuid) to authenticated;

-- ─── 기록하면 그 회차 멈춤(CHL-R21) ───────────────────────────────────

create or replace function public.records_stop_alarm_runs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.challenge_alarm_runs r
     set stopped = 'recorded', next_at = null
   where r.user_id = new.user_id
     and r.day_key = new.day_key
     and r.stopped is null
     and r.alarm_id in (select a.id from public.challenge_alarms a where a.challenge_id = new.challenge_id);
  return null;
end
$$;
revoke execute on function public.records_stop_alarm_runs() from public, anon, authenticated;

create trigger records_stop_alarm_runs
after insert on public.records
for each row execute function public.records_stop_alarm_runs();

-- ─── 1분 예약 작업(CHL-R20, R21) ──────────────────────────────────────

-- cron(1분마다)용. service_role만. {sent, resent, stopped}를 돌려준다.
-- 첫 알림: 최근 5분(지금 분 포함, 지금-4분 ~ 지금)의 각 분마다 KST 요일·시:분이 맞는 알림을 찾아
--   보낼 참여자의 회차를 만들고(on conflict do nothing) 푸시를 넣는다. cron이 늦거나 한 번 걸러도 놓치지 않게 한다.
--   요일·day_key는 그 알림 분 기준이다. 새벽 4시 전 알림은 전날 day_key의 알림이 된다(원칙 12).
--   알림 행을 그 분 뒤에 넣었으면(created_at의 분 > 알림 분) 그 분 것은 놓친 것으로 보고 보내지 않는다.
--   이미 보낸 회차는 (alarm_id, user_id, day_key) 유일 제약으로 다시 들어가지 않는다. 다음 다시 알림은 실제로 보낸 분 기준.
-- 다시 알림: next_at이 지난 진행 중 회차를 for update skip locked로 집어, 보내지 않는 사람 조건을 다시 보고 보내거나 멈춘다.
--   하루(새벽 4시)가 바뀌었으면(day_key_of(지금) <> 회차 day_key) 보내지 않고 done으로 멈춘다.
-- 그 사이 넣은 outbox 행은 모아서 마지막에 send-push를 한 번만 깨운다(app.push_kick_defer).
create or replace function public.challenge_alarm_tick()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_min timestamptz := date_trunc('minute', public.app_now());
  v_day date := public.day_key_of(public.app_now());
  v_prev text := coalesce(nullif(current_setting('app.push_kick_defer', true), ''), 'off');
  v_sent int := 0;
  v_resent int := 0;
  v_stopped int := 0;
  v_run record;
  v_block text;
  v_run_id uuid;
begin
  perform set_config('app.push_kick_defer', 'on', true);

  -- 첫 알림
  for v_run in
    select a.id as alarm_id, a.challenge_id, cp.user_id, c.alarm_repeat_interval_min as interval_min, m.day_key
    from (
      select t.at, t.at at time zone 'Asia/Seoul' as local, public.day_key_of(t.at) as day_key
      from generate_series(v_min - interval '4 minutes', v_min, interval '1 minute') as t(at)
    ) m
    join public.challenge_alarms a
      on a.at_time = m.local::time
     and extract(isodow from m.local)::smallint = any (a.weekdays)
     and date_trunc('minute', a.created_at) <= m.at
    join public.challenges c on c.id = a.challenge_id
    join public.challenge_participants cp on cp.challenge_id = a.challenge_id
    where m.day_key between c.start_date and c.end_date
    order by m.at
  loop
    continue when public.challenge_alarm_block(v_run.challenge_id, v_run.user_id, v_run.day_key, v_now) is not null;
    insert into public.challenge_alarm_runs (alarm_id, user_id, day_key, sent_count, next_at, stopped)
    values (
      v_run.alarm_id, v_run.user_id, v_run.day_key, 1,
      case when v_run.interval_min is not null then v_min + make_interval(mins => v_run.interval_min) end,
      case when v_run.interval_min is null then 'done' end
    )
    on conflict (alarm_id, user_id, day_key) do nothing
    returning id into v_run_id;
    if v_run_id is not null then
      perform public.challenge_alarm_push(v_run_id);
      v_sent := v_sent + 1;
    end if;
    v_run_id := null;
  end loop;

  -- 다시 알림
  for v_run in
    select r.id, r.user_id, r.day_key, r.sent_count, a.challenge_id,
           c.alarm_repeat_interval_min as interval_min, c.alarm_repeat_count as repeat_count
    from public.challenge_alarm_runs r
    join public.challenge_alarms a on a.id = r.alarm_id
    join public.challenges c on c.id = a.challenge_id
    where r.stopped is null and r.next_at <= v_now
    order by r.next_at
    for update of r skip locked
  loop
    -- 하루가 바뀌었으면 그 회차는 끝(다음 정해진 알림이 새 day_key로 온다)
    if v_day <> v_run.day_key then
      v_block := 'done';
    else
      v_block := public.challenge_alarm_block(v_run.challenge_id, v_run.user_id, v_run.day_key, v_now);
    end if;
    if v_block is null and (v_run.interval_min is null or v_run.sent_count - 1 >= v_run.repeat_count) then
      v_block := 'done';
    end if;
    if v_block is not null then
      update public.challenge_alarm_runs
         set stopped = case when v_block = 'recorded' then 'recorded' else 'done' end, next_at = null
       where id = v_run.id;
      v_stopped := v_stopped + 1;
      continue;
    end if;

    update public.challenge_alarm_runs
       set sent_count = v_run.sent_count + 1,
           next_at = case when v_run.sent_count >= v_run.repeat_count then null
                          else v_min + make_interval(mins => v_run.interval_min) end,
           stopped = case when v_run.sent_count >= v_run.repeat_count then 'done' end
     where id = v_run.id;
    perform public.challenge_alarm_push(v_run.id);
    v_resent := v_resent + 1;
  end loop;

  perform set_config('app.push_kick_defer', v_prev, true);

  if v_sent + v_resent > 0 then
    perform public.kick_send_push();
  end if;
  return jsonb_build_object('sent', v_sent, 'resent', v_resent, 'stopped', v_stopped);
end
$$;
revoke execute on function public.challenge_alarm_tick() from public, anon, authenticated;
grant execute on function public.challenge_alarm_tick() to service_role;

-- ─── 예약 작업 등록 ───────────────────────────────────────────────────

-- 20261123000801과 같다. challenge-alarm-tick(1분마다)만 더했다(일곱 작업).
create or replace function public.register_cron_jobs()
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron 없음: cron 작업을 등록하지 않음';
    return 0;
  end if;
  -- cron 스키마는 PGlite에 없으므로 동적 SQL로 부른다(Global Constraints)
  execute $q$select cron.schedule('send-push-every-minute', '* * * * *', 'select public.kick_send_push()')$q$;
  execute $q$select cron.schedule('notify-media-expiring', '0 1 1 * *', 'select public.notify_media_expiring()')$q$;
  execute $q$select cron.schedule('purge-storage', '*/5 * * * *', 'select public.kick_purge_storage()')$q$;
  execute $q$select cron.schedule('expire-record-media', '30 19 * * *', 'select public.expire_record_media()')$q$;
  -- 매일 20:00 UTC(= 05:00 KST)
  execute $q$select cron.schedule('purge-old-reports', '0 20 * * *', 'select public.purge_old_reports()')$q$;
  -- 5분마다: 운영자 알림이 아직 outbox에 들어가지 않은 신고를 다시 깨운다(#194)
  execute $q$select cron.schedule('retry-operator-notices', '*/5 * * * *', 'select public.retry_operator_notices()')$q$;
  -- 1분마다: 챌린지 알림 첫 알림·다시 알림(CHL-R20, R21)
  execute $q$select cron.schedule('challenge-alarm-tick', '* * * * *', 'select public.challenge_alarm_tick()')$q$;
  return 7;
end
$$;
revoke execute on function public.register_cron_jobs() from public, anon, authenticated;
grant execute on function public.register_cron_jobs() to service_role;

-- pg_cron이 있는 호스팅에서는 바로 등록한다(같은 이름이면 바꿔 쓰므로 여러 번 불러도 작업이 늘지 않는다).
-- PGlite·로컬에는 확장이 없어 0을 돌려주고 아무것도 하지 않는다.
select public.register_cron_jobs();

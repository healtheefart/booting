-- 챌린지·입력 항목·참여(04-challenges). CHL-R1~R6, R10, R13~R18
-- 진행률(challenge_progress, challenge_streak)은 records 테이블이 필요해서 20261123000005_records.sql에서 만든다.
-- 수정·삭제(CHL-R11, R12)는 M5. 여기서는 update·delete 정책을 만들지 않는다.

-- ─── 검증 함수 ────────────────────────────────────────────────────────

-- record_limit: {mode: none} | {mode: per_day, value: 1~30 정수} | {mode: interval, value: 1~24 정수}(CHL-R5, R18)
create or replace function public.is_valid_record_limit(rl jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when rl is null or jsonb_typeof(rl) <> 'object' then false
    when rl ->> 'mode' = 'none' then coalesce(jsonb_typeof(rl -> 'value'), 'null') = 'null'
    when rl ->> 'mode' in ('per_day', 'interval') and jsonb_typeof(rl -> 'value') = 'number' then
      (rl ->> 'value')::numeric = trunc((rl ->> 'value')::numeric)
      and (rl ->> 'value')::numeric between 1 and (case when rl ->> 'mode' = 'per_day' then 30 else 24 end)
    else false
  end
$$;

-- 선택지: select면 1~10개, 모두 공백 아닌 문자열, 중복 없음. 다른 형식이면 비어 있어야 한다(CHL-R3, R18).
create or replace function public.is_valid_field_options(kind text, options jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when kind = 'select' then
      options is not null
      and jsonb_typeof(options) = 'array'
      and jsonb_array_length(options) between 1 and 10
      and not exists (
        select 1 from jsonb_array_elements(options) e
        where jsonb_typeof(e) <> 'string' or char_length(trim(e #>> '{}')) = 0
      )
      and (select count(distinct e #>> '{}') from jsonb_array_elements(options) e) = jsonb_array_length(options)
    else options is null or jsonb_typeof(options) = 'null'
  end
$$;

-- ─── 테이블 ───────────────────────────────────────────────────────────

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid null references public.profiles (id) on delete set null,
  type text not null check (type in ('proof', 'budget', 'accumulate')),
  title text not null check (char_length(trim(title)) between 1 and 20), -- 공백 포함 20자(ADR-0014)
  start_date date not null,
  end_date date not null,
  goal_value numeric null,
  budget_amount numeric null,
  metric_field_id uuid null,
  record_limit jsonb not null default '{"mode":"none"}'::jsonb check (public.is_valid_record_limit(record_limit)),
  icon text null check (icon is null or char_length(icon) <= 16),
  ranking_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint challenges_dates check (end_date >= start_date),
  -- 타입별 필수 값(CHL-R2)
  constraint challenges_type_values check (
    case type
      when 'proof' then goal_value is not null and goal_value >= 1 and goal_value = trunc(goal_value) and budget_amount is null
      when 'budget' then budget_amount is not null and budget_amount > 0 and goal_value is null
      when 'accumulate' then goal_value is not null and goal_value > 0 and budget_amount is null
    end
  )
);
alter table public.challenges enable row level security;
create index challenges_group_idx on public.challenges (group_id);

create trigger challenges_set_updated_at
before update on public.challenges
for each row execute function public.set_updated_at();

create table public.challenge_fields (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 40 and key = trim(key)),
  label text not null check (char_length(trim(label)) between 1 and 20),
  kind text not null check (kind in ('number', 'text', 'select', 'boolean')),
  unit text null,
  options jsonb null,
  required boolean not null default false,
  sort_order int not null default 0,
  unique (challenge_id, key),
  constraint challenge_fields_options check (public.is_valid_field_options(kind, options))
);
alter table public.challenge_fields enable row level security;

alter table public.challenges
  add constraint challenges_metric_field_fk
  foreign key (metric_field_id) references public.challenge_fields (id) on delete set null;

-- 챌린지당 입력 항목 5개 상한(CHL-R18)
create or replace function public.challenge_fields_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.challenge_fields where challenge_id = new.challenge_id) >= 5 then
    raise exception using errcode = 'P0001', message = 'invalid_fields';
  end if;
  return new;
end
$$;
revoke execute on function public.challenge_fields_limit() from public, anon, authenticated;

create trigger challenge_fields_limit
before insert on public.challenge_fields
for each row execute function public.challenge_fields_limit();

create table public.challenge_participants (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  custom_title text null check (custom_title is null or char_length(trim(custom_title)) between 1 and 20),
  primary key (challenge_id, user_id)
);
alter table public.challenge_participants enable row level security;
create index challenge_participants_user_idx on public.challenge_participants (user_id);

-- ─── 헬퍼 ─────────────────────────────────────────────────────────────

-- 챌린지가 속한 그룹(RLS 정책용)
create or replace function public.group_of_challenge(cid uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.group_id from public.challenges c where c.id = cid
$$;
revoke execute on function public.group_of_challenge(uuid) from public, anon;
grant execute on function public.group_of_challenge(uuid) to authenticated;

-- ─── RLS ──────────────────────────────────────────────────────────────
-- insert·update·delete는 RPC로만(정책 없음).

create policy challenges_select on public.challenges
for select to authenticated
using (public.is_group_member(group_id));

create policy challenge_fields_select on public.challenge_fields
for select to authenticated
using (public.is_group_member(public.group_of_challenge(challenge_id)));

-- custom_title은 본인만 읽는다(CHL-R13). 다른 참여자 목록은 challenge_participants_public으로.
create policy challenge_participants_select on public.challenge_participants
for select to authenticated
using (user_id = (select auth.uid()));

create view public.challenge_participants_public
with (security_invoker = false)
as
select cp.challenge_id, cp.user_id, cp.joined_at
from public.challenge_participants cp
where public.is_group_member(public.group_of_challenge(cp.challenge_id));

revoke all on public.challenge_participants_public from public, anon, authenticated;
grant select on public.challenge_participants_public to authenticated;

-- ─── RPC ──────────────────────────────────────────────────────────────

-- p: {group_id, type, title, icon?, start_date, end_date, goal_value?, budget_amount?, ranking_enabled?,
--     record_limit, fields:[{key,label,kind,unit?,options?,required}], metric_field_key?}
create or replace function public.create_challenge(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_gid uuid;
  v_type text;
  v_title text;
  v_icon text;
  v_start date;
  v_end date;
  v_goal numeric;
  v_budget numeric;
  v_ranking boolean;
  v_limit jsonb;
  v_fields jsonb;
  v_metric_key text;
  v_metric_field jsonb;
  v_cid uuid;
  v_ok boolean := true;
  f jsonb;
  i int;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_challenge';
  end if;

  begin
    v_gid := (p ->> 'group_id')::uuid;
  exception when others then
    v_ok := false;
  end;
  if not v_ok or v_gid is null or not public.is_group_member(v_gid) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;

  -- 기본 값(CHL-R1, R2, R14, R15)
  v_type := p ->> 'type';
  v_title := trim(p ->> 'title');
  v_icon := nullif(p ->> 'icon', '');
  v_limit := coalesce(p -> 'record_limit', '{"mode":"none"}'::jsonb);
  if coalesce(jsonb_typeof(p -> 'goal_value'), 'null') not in ('number', 'null')
     or coalesce(jsonb_typeof(p -> 'budget_amount'), 'null') not in ('number', 'null')
     or coalesce(jsonb_typeof(p -> 'ranking_enabled'), 'null') not in ('boolean', 'null') then
    raise exception using errcode = 'P0001', message = 'invalid_challenge';
  end if;
  v_goal := (p ->> 'goal_value')::numeric;
  v_budget := (p ->> 'budget_amount')::numeric;
  v_ranking := coalesce((p ->> 'ranking_enabled')::boolean, false);
  begin
    v_start := (p ->> 'start_date')::date;
    v_end := (p ->> 'end_date')::date;
  exception when others then
    v_ok := false;
  end;

  if not v_ok
     or v_type is null or v_type not in ('proof', 'budget', 'accumulate')
     or v_title is null or char_length(v_title) not between 1 and 20
     or v_start is null or v_end is null or v_end < v_start
     or (v_icon is not null and char_length(v_icon) > 16)
     or not public.is_valid_record_limit(v_limit)
     or (v_type = 'proof' and not (v_goal is not null and v_goal >= 1 and v_goal = trunc(v_goal) and v_budget is null))
     or (v_type = 'budget' and not (v_budget is not null and v_budget > 0 and v_goal is null))
     or (v_type = 'accumulate' and not (v_goal is not null and v_goal > 0 and v_budget is null))
  then
    raise exception using errcode = 'P0001', message = 'invalid_challenge';
  end if;

  -- 입력 항목(CHL-R3, R18)
  v_fields := coalesce(p -> 'fields', '[]'::jsonb);
  if jsonb_typeof(v_fields) <> 'array' or jsonb_array_length(v_fields) > 5 then
    raise exception using errcode = 'P0001', message = 'invalid_fields';
  end if;
  for f in select value from jsonb_array_elements(v_fields) loop
    if jsonb_typeof(f) <> 'object'
       or coalesce(char_length(trim(f ->> 'key')), 0) not between 1 and 40
       or coalesce(char_length(trim(f ->> 'label')), 0) not between 1 and 20
       or coalesce(f ->> 'kind', '') not in ('number', 'text', 'select', 'boolean')
       or coalesce(jsonb_typeof(f -> 'required'), 'null') not in ('boolean', 'null')
       or coalesce(jsonb_typeof(f -> 'unit'), 'null') not in ('string', 'null')
       or not public.is_valid_field_options(f ->> 'kind', case when f ->> 'kind' = 'select' then f -> 'options' else null end)
       or (f ->> 'kind' <> 'select' and coalesce(jsonb_typeof(f -> 'options'), 'null') not in ('null', 'array'))
    then
      raise exception using errcode = 'P0001', message = 'invalid_fields';
    end if;
  end loop;
  if (select count(distinct trim(e ->> 'key')) from jsonb_array_elements(v_fields) e) <> jsonb_array_length(v_fields) then
    raise exception using errcode = 'P0001', message = 'invalid_fields';
  end if;

  -- 집계 대상 항목: 예산형·누적형은 필수, 숫자 형식의 필수 항목이어야 한다(CHL-R4)
  v_metric_key := nullif(trim(p ->> 'metric_field_key'), '');
  if v_type in ('budget', 'accumulate') and v_metric_key is null then
    raise exception using errcode = 'P0001', message = 'invalid_metric';
  end if;
  if v_metric_key is not null then
    select e into v_metric_field from jsonb_array_elements(v_fields) e where trim(e ->> 'key') = v_metric_key;
    if v_metric_field is null
       or v_metric_field ->> 'kind' <> 'number'
       or coalesce((v_metric_field -> 'required')::boolean, false) is not true then
      raise exception using errcode = 'P0001', message = 'invalid_metric';
    end if;
  end if;

  insert into public.challenges (
    group_id, created_by, type, title, start_date, end_date, goal_value, budget_amount,
    record_limit, icon, ranking_enabled
  ) values (
    v_gid, v_uid, v_type, v_title, v_start, v_end, v_goal, v_budget,
    v_limit, v_icon, v_ranking
  ) returning id into v_cid;

  for f, i in select value, ordinality::int - 1 from jsonb_array_elements(v_fields) with ordinality loop
    insert into public.challenge_fields (challenge_id, key, label, kind, unit, options, required, sort_order)
    values (
      v_cid,
      trim(f ->> 'key'),
      trim(f ->> 'label'),
      f ->> 'kind',
      nullif(trim(f ->> 'unit'), ''),
      case when f ->> 'kind' = 'select' then f -> 'options' else null end,
      coalesce((f -> 'required')::boolean, false),
      i
    );
  end loop;

  if v_metric_key is not null then
    update public.challenges c
       set metric_field_id = (select cf.id from public.challenge_fields cf where cf.challenge_id = v_cid and cf.key = v_metric_key)
     where c.id = v_cid;
  end if;

  insert into public.challenge_participants (challenge_id, user_id, joined_at)
  values (v_cid, v_uid, public.app_now());

  perform public.post_system_message(
    v_gid,
    public.nickname_of(v_uid) || '님이 ''' || v_title || ''' 챌린지를 만들었어요',
    'challenge', v_cid, 'notice'
  );
  return v_cid;
end
$$;
revoke execute on function public.create_challenge(jsonb) from public, anon;
grant execute on function public.create_challenge(jsonb) to authenticated;

create or replace function public.join_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.challenges%rowtype;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select * into v_c from public.challenges where id = p_challenge_id;
  if not found or not public.is_group_member(v_c.group_id) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
  if public.current_day_key() > v_c.end_date then
    raise exception using errcode = 'P0001', message = 'challenge_ended';
  end if;

  insert into public.challenge_participants (challenge_id, user_id, joined_at)
  values (p_challenge_id, v_uid, public.app_now())
  on conflict (challenge_id, user_id) do nothing;
end
$$;
revoke execute on function public.join_challenge(uuid) from public, anon;
grant execute on function public.join_challenge(uuid) to authenticated;

-- 참여 취소: 행만 지우고 기록은 남긴다(CHL-R16)
create or replace function public.leave_challenge(p_challenge_id uuid)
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
  delete from public.challenge_participants where challenge_id = p_challenge_id and user_id = v_uid;
end
$$;
revoke execute on function public.leave_challenge(uuid) from public, anon;
grant execute on function public.leave_challenge(uuid) to authenticated;

-- 내 제목(CHL-R13). null이면 지운다.
create or replace function public.set_custom_title(p_challenge_id uuid, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := trim(p_title);
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_title is not null and char_length(v_title) not between 1 and 20 then
    raise exception using errcode = 'P0001', message = 'invalid_challenge';
  end if;

  update public.challenge_participants
     set custom_title = v_title
   where challenge_id = p_challenge_id and user_id = v_uid;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_participant';
  end if;
end
$$;
revoke execute on function public.set_custom_title(uuid, text) from public, anon;
grant execute on function public.set_custom_title(uuid, text) to authenticated;

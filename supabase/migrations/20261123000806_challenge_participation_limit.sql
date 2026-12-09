-- 끝나지 않은 챌린지 참여 5개 상한(04-challenges CHL-R24·R25, 02-groups GRP-R10·R13·R23, ADR-0040). M8 Task 11
-- 1) challenge_participants BEFORE INSERT 트리거: 한 사람이 지금 멤버인 방들의 끝나지 않은(시작 전·진행 중) 챌린지에
--    이미 5개 참여 중이면 challenge_participation_limit. 참여하기(join_challenge)와 만들기(create_challenge, 만든 사람 참여)
--    둘 다 이 트리거를 거친다. 만들기를 거부하면 같은 트랜잭션의 챌린지 행도 남지 않는다.
-- 2) group_members.left_at이 채워질 때(나가기·내보내기·1대1 방 나가기) 그 방의 끝나지 않은 챌린지 참여 행을 지운다.
--    끝난 챌린지 참여와 기록은 남긴다(records는 challenges에만 외래키). 마지막 멤버는 left_at을 채우지 않고
--    delete_group_rows로 그룹째 지워지므로(leave_group) 이 트리거와 겹치지 않는다.
-- 3) 이 규칙 전에 나간 멤버에게 남은 끝나지 않은 참여 행을 한 번 지운다.
-- 4) create_challenge: 종료일이 오늘보다 앞이면 challenge_end_in_past. update_challenge: 끝난 챌린지의 종료일 변경은 challenge_ended.
--    두 함수는 최신 정의(20261123000004, 20261123000402)를 그대로 옮기고 날짜 확인만 더한다.

-- ─── 1) 참여 상한 트리거(CHL-R24) ─────────────────────────────────────

create or replace function public.challenge_participation_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 같은 사람의 동시 참여가 서로를 못 보고 둘 다 통과하지 않도록, 세기 전에 사람 단위 잠금을 잡는다(트랜잭션 끝에 풀림).
  perform pg_advisory_xact_lock(hashtext('challenge_participation:' || new.user_id::text));

  -- 지금 멤버인 방의 끝나지 않은 챌린지 참여만 센다. 같은 챌린지 다시 참여(join_challenge의 on conflict)는 빼고 센다.
  if (
    select count(*)
    from public.challenge_participants cp
    join public.challenges c on c.id = cp.challenge_id
    join public.group_members gm
      on gm.group_id = c.group_id and gm.user_id = cp.user_id and gm.left_at is null
    where cp.user_id = new.user_id
      and cp.challenge_id <> new.challenge_id
      and public.current_day_key() <= c.end_date
  ) >= 5 then
    raise exception using errcode = 'P0001', message = 'challenge_participation_limit';
  end if;
  return new;
end
$$;
revoke execute on function public.challenge_participation_limit() from public, anon, authenticated;

create trigger challenge_participation_limit
before insert on public.challenge_participants
for each row execute function public.challenge_participation_limit();

-- ─── 2) 나가기·내보내기 때 끝나지 않은 참여 정리(GRP-R10·R13·R23) ─────

create or replace function public.group_members_end_participation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 참여 상한 트리거와 같은 사람 단위 잠금: 같은 사람의 참여하기와 동시에 나가도 참여 행이 남지 않게 한다.
  perform pg_advisory_xact_lock(hashtext('challenge_participation:' || new.user_id::text));
  delete from public.challenge_participants cp
  using public.challenges c
  where c.id = cp.challenge_id
    and c.group_id = new.group_id
    and cp.user_id = new.user_id
    and public.current_day_key() <= c.end_date;
  return null;
end
$$;
revoke execute on function public.group_members_end_participation() from public, anon, authenticated;

-- group_members_close_direct_left(20261123000803)와 같은 조건. 서로 다른 표만 바꿔 실행 순서와 무관하다.
create trigger group_members_end_participation
after update of left_at on public.group_members
for each row when (old.left_at is null and new.left_at is not null)
execute function public.group_members_end_participation();

-- ─── 3) 이미 나간 멤버에게 남은 끝나지 않은 참여 행 정리 ──────────────

delete from public.challenge_participants cp
using public.challenges c, public.group_members gm
where c.id = cp.challenge_id
  and gm.group_id = c.group_id
  and gm.user_id = cp.user_id
  and gm.left_at is not null
  and public.current_day_key() <= c.end_date;

-- ─── 4) 날짜 확인(CHL-R25) ────────────────────────────────────────────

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

  -- 종료일이 오늘보다 앞이면 만들 수 없다(CHL-R25). 끝난 챌린지를 만든 뒤 늘려 상한을 피하는 길을 막는다.
  if v_end < public.current_day_key() then
    raise exception using errcode = 'P0001', message = 'challenge_end_in_past';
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

-- 수정 허용 키: title, end_date, goal_value, budget_amount, ranking_enabled. 그 밖의 키는 invalid_patch.
create or replace function public.update_challenge(p_challenge_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.challenges%rowtype;
  v_title text;
  v_end date;
  v_goal numeric;
  v_budget numeric;
  v_ranking boolean;
  v_ok boolean := true;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_patch';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_patch) k
    where k not in ('title', 'end_date', 'goal_value', 'budget_amount', 'ranking_enabled')
  ) then
    raise exception using errcode = 'P0001', message = 'invalid_patch';
  end if;

  select * into v_c from public.challenges where id = p_challenge_id for update;
  if not found or not public.can_manage_challenge(p_challenge_id) then
    raise exception using errcode = 'P0001', message = 'not_allowed';
  end if;

  if (p_patch ? 'title' and jsonb_typeof(p_patch -> 'title') <> 'string')
     or (p_patch ? 'end_date' and jsonb_typeof(p_patch -> 'end_date') <> 'string')
     or (p_patch ? 'goal_value' and jsonb_typeof(p_patch -> 'goal_value') not in ('number', 'null'))
     or (p_patch ? 'budget_amount' and jsonb_typeof(p_patch -> 'budget_amount') not in ('number', 'null'))
     or (p_patch ? 'ranking_enabled' and jsonb_typeof(p_patch -> 'ranking_enabled') <> 'boolean') then
    raise exception using errcode = 'P0001', message = 'invalid_challenge';
  end if;

  v_title := case when p_patch ? 'title' then trim(p_patch ->> 'title') else v_c.title end;
  v_goal := case when p_patch ? 'goal_value' then (p_patch ->> 'goal_value')::numeric else v_c.goal_value end;
  v_budget := case when p_patch ? 'budget_amount' then (p_patch ->> 'budget_amount')::numeric else v_c.budget_amount end;
  v_ranking := case when p_patch ? 'ranking_enabled' then (p_patch ->> 'ranking_enabled')::boolean else v_c.ranking_enabled end;
  begin
    v_end := case when p_patch ? 'end_date' then (p_patch ->> 'end_date')::date else v_c.end_date end;
  exception when others then
    v_ok := false;
  end;

  -- 끝난 챌린지는 종료일을 바꿀 수 없다(CHL-R25). 종료일을 그대로 보내면(앱은 늘 함께 보낸다) 다른 항목은 고칠 수 있다.
  if v_ok and v_end is distinct from v_c.end_date and public.current_day_key() > v_c.end_date then
    raise exception using errcode = 'P0001', message = 'challenge_ended';
  end if;

  -- 값 규칙은 만들 때와 같다(CHL-R2). 타입에 없는 목표·예산은 거부.
  if not v_ok
     or v_title is null or char_length(v_title) not between 1 and 20
     or v_end is null or v_end < v_c.start_date
     or (v_c.type = 'proof' and not (v_goal is not null and v_goal >= 1 and v_goal = trunc(v_goal) and v_budget is null))
     or (v_c.type = 'budget' and not (v_budget is not null and v_budget > 0 and v_goal is null))
     or (v_c.type = 'accumulate' and not (v_goal is not null and v_goal > 0 and v_budget is null))
  then
    raise exception using errcode = 'P0001', message = 'invalid_challenge';
  end if;

  update public.challenges
     set title = v_title, end_date = v_end, goal_value = v_goal, budget_amount = v_budget, ranking_enabled = v_ranking
   where id = p_challenge_id;
end
$$;
revoke execute on function public.update_challenge(uuid, jsonb) from public, anon;
grant execute on function public.update_challenge(uuid, jsonb) to authenticated;

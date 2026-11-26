-- 챌린지 수정·삭제, 기록 삭제. CHL-R11, R12, R15, REC-R12 (M5 Task 2)
-- 챌린지·기록 테이블에는 update·delete 정책이 없다(M1~M4). 변경은 이 RPC로만 한다.
-- challenge_fields는 update·delete 정책도 권한도 없어서 시작 전후 모두 앱에서 바꿀 수 없다(RLS가 0행으로 막는다).

-- 현재 멤버이고 만든 사람이거나 그룹 owner인가. 앱은 수정 진입 버튼을 보일지 정할 때 쓴다(자기 권한만 알려 준다).
create or replace function public.can_manage_challenge(p_challenge_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.challenges c
    join public.group_members gm on gm.group_id = c.group_id and gm.user_id = auth.uid() and gm.left_at is null
    where c.id = p_challenge_id
      and (c.created_by = auth.uid() or gm.role = 'owner')
  )
$$;
revoke execute on function public.can_manage_challenge(uuid) from public, anon;
grant execute on function public.can_manage_challenge(uuid) to authenticated;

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

-- 챌린지와 하위 행(fields·participants·records, cascade)을 지우고 Storage 파일 삭제를 예약한다.
-- 활동 소식·알림 메시지는 지우지 않는다(채팅 기록).
create or replace function public.delete_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_gid uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select group_id into v_gid from public.challenges where id = p_challenge_id for update;
  if v_gid is null or not public.can_manage_challenge(p_challenge_id) then
    raise exception using errcode = 'P0001', message = 'not_allowed';
  end if;

  insert into public.storage_deletions (bucket, path, is_prefix)
  values ('records', v_gid::text || '/' || p_challenge_id::text || '/', true);
  delete from public.challenges where id = p_challenge_id;
end
$$;
revoke execute on function public.delete_challenge(uuid) from public, anon;
grant execute on function public.delete_challenge(uuid) to authenticated;

-- 본인 기록만. 영상·썸네일(만료돼 null이면 건너뜀) 삭제 예약 → 활동 소식 메시지 삭제 → 기록 삭제.
-- 진행률은 records에서 계산하는 함수라서 자동으로 다시 계산된다. 반응·댓글은 cascade.
create or replace function public.delete_record(p_record_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_r public.records%rowtype;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select * into v_r from public.records where id = p_record_id for update;
  if not found or v_r.user_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'not_allowed';
  end if;

  insert into public.storage_deletions (bucket, path)
  select 'records', p from unnest(array[v_r.video_path, v_r.thumb_path]) p where p is not null;

  delete from public.messages where ref_type = 'record' and ref_id = p_record_id;
  delete from public.records where id = p_record_id;
end
$$;
revoke execute on function public.delete_record(uuid) from public, anon;
grant execute on function public.delete_record(uuid) to authenticated;

-- 기록·진행률·하루 영상(05-records, 04-challenges 진행률, 06-reel).
-- REC-R6~R13, CHL-R5, R7~R9, R16~R18, REEL-R1, R2, R11

create table public.records (
  id uuid primary key default gen_random_uuid(), -- 앱이 만든 id(재시도 중복 방지 키, REC-R6)
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  video_path text null,
  thumb_path text null,
  media_expired_at timestamptz null,
  duration_ms int not null check (duration_ms between 2000 and 5500),
  captured_at timestamptz not null,
  day_key date not null, -- records_before_insert가 captured_at으로 계산한다(앱 값은 무시)
  "values" jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.records enable row level security;
create index records_challenge_user_day_idx on public.records (challenge_id, user_id, day_key);

-- ─── 입력값 검증(REC-R7, CHL-R18) ─────────────────────────────────────

create or replace function public.validate_record_values(p_challenge_id uuid, p_values jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  f record;
  v jsonb;
  t text;
  v_type text;
  v_metric uuid;
begin
  if p_values is null or jsonb_typeof(p_values) <> 'object' then
    return false;
  end if;

  -- 정의에 없는 key
  if exists (
    select 1 from jsonb_object_keys(p_values) k
    where not exists (select 1 from public.challenge_fields cf where cf.challenge_id = p_challenge_id and cf.key = k)
  ) then
    return false;
  end if;

  select c.type, c.metric_field_id into v_type, v_metric from public.challenges c where c.id = p_challenge_id;

  for f in select * from public.challenge_fields cf where cf.challenge_id = p_challenge_id loop
    v := p_values -> f.key;
    t := coalesce(jsonb_typeof(v), 'null');
    if t = 'null' then
      if f.required then
        return false;
      end if;
      continue;
    end if;

    case f.kind
      when 'number' then
        if t <> 'number' then
          return false;
        end if;
        -- 예산형 집계 항목은 0 이상(환불·음수 불가, CHL-R18)
        if v_type = 'budget' and f.id = v_metric and (v #>> '{}')::numeric < 0 then
          return false;
        end if;
      when 'text' then
        if t <> 'string' or char_length(v #>> '{}') > 100 then
          return false;
        end if;
        if f.required and char_length(trim(v #>> '{}')) = 0 then
          return false;
        end if;
      when 'select' then
        if t <> 'string' or not (f.options ? (v #>> '{}')) then
          return false;
        end if;
      when 'boolean' then
        if t <> 'boolean' then
          return false;
        end if;
      else
        return false;
    end case;
  end loop;

  return true;
end
$$;
revoke execute on function public.validate_record_values(uuid, jsonb) from public, anon, authenticated;

-- ─── 트리거 ───────────────────────────────────────────────────────────

-- 설계 0~4단계 + 3-1. 판정은 모두 captured_at(촬영 시각) 기준이다(REC-R13).
create or replace function public.records_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_c public.challenges%rowtype;
  v_limit_mode text;
  v_limit_value int;
  v_count int;
begin
  new.user_id := coalesce(new.user_id, auth.uid());
  new.day_key := public.day_key_of(new.captured_at);
  new.media_expired_at := null;
  new.created_at := v_now;

  -- 같은 id가 이미 있으면 검사하지 않는다. on conflict (id) do nothing이 조용히 무시한다(REC-R6 재시도).
  -- (not null 검사는 충돌 판정보다 먼저라서 위 값은 채워 둔다)
  if exists (select 1 from public.records r where r.id = new.id) then
    return new;
  end if;

  -- 0. 촬영 시각 인정 범위(REC-R13)
  if new.captured_at < v_now - interval '24 hours' then
    raise exception using errcode = 'P0001', message = 'record_too_old';
  end if;
  if new.captured_at > v_now + interval '5 minutes' then
    raise exception using errcode = 'P0001', message = 'record_in_future';
  end if;

  -- 1. 참여자이고 지금 그룹 멤버인지, 기간 안인지(REC-R7, CHL-R17)
  select * into v_c from public.challenges c where c.id = new.challenge_id;
  if not found
     or not exists (
       select 1 from public.challenge_participants cp
       where cp.challenge_id = new.challenge_id and cp.user_id = new.user_id
     )
     or not exists (
       select 1 from public.group_members gm
       where gm.group_id = v_c.group_id and gm.user_id = new.user_id and gm.left_at is null
     )
  then
    raise exception using errcode = 'P0001', message = 'not_participant';
  end if;

  -- 2. day_key는 위에서 계산했다(REC-R8)
  if new.day_key < v_c.start_date or new.day_key > v_c.end_date or public.day_key_of(v_now) > v_c.end_date then
    raise exception using errcode = 'P0001', message = 'challenge_not_active';
  end if;

  -- 3, 3-1. 입력값
  if not public.validate_record_values(new.challenge_id, new."values") then
    raise exception using errcode = 'P0001', message = 'invalid_values';
  end if;

  -- 3-2. 영상·썸네일 경로는 이 기록 id의 규칙 경로만(core-beliefs 3·7). 영구 실패다.
  -- storage.objects 존재는 확인하지 않는다(앱은 업로드를 마친 뒤 INSERT한다).
  if new.video_path is null
     or new.thumb_path is null
     or new.video_path <> v_c.group_id::text || '/' || new.challenge_id::text || '/' || new.id::text || '.mp4'
     or new.thumb_path <> v_c.group_id::text || '/' || new.challenge_id::text || '/' || new.id::text || '.jpg'
  then
    raise exception using errcode = 'P0001', message = 'invalid_media_path';
  end if;

  -- 4. 기록 제한. 같은 사용자·챌린지의 동시 INSERT를 줄 세운다(REC-R7, CHL-R5)
  perform pg_advisory_xact_lock(hashtext(new.challenge_id::text || new.user_id::text));

  -- lock을 기다리는 동안 같은 id의 재시도가 먼저 저장됐을 수 있다. 다시 보고 건너뛴다(REC-R6).
  -- 안 그러면 그 행이 제한 개수에 잡혀 record_limit_reached(영구 실패)가 날 수 있다.
  -- (PGlite 테스트는 진짜 동시성을 재현하지 못해 함수 정의의 순서만 확인한다)
  if exists (select 1 from public.records r where r.id = new.id) then
    return new;
  end if;

  v_limit_mode := v_c.record_limit ->> 'mode';
  v_limit_value := (v_c.record_limit ->> 'value')::int;

  select count(*) into v_count
  from public.records r
  where r.challenge_id = new.challenge_id and r.user_id = new.user_id and r.day_key = new.day_key;

  if v_limit_mode = 'per_day' and v_count >= v_limit_value then
    raise exception using errcode = 'P0001', message = 'record_limit_reached';
  end if;
  if v_limit_mode = 'interval' and exists (
    select 1 from public.records r
    where r.challenge_id = new.challenge_id and r.user_id = new.user_id
      and r.captured_at > new.captured_at - make_interval(hours => v_limit_value)
      and r.captured_at < new.captured_at + make_interval(hours => v_limit_value)
  ) then
    raise exception using errcode = 'P0001', message = 'record_limit_reached';
  end if;
  if v_count >= 30 then
    raise exception using errcode = 'P0001', message = 'daily_cap_reached';
  end if;

  return new;
end
$$;
revoke execute on function public.records_before_insert() from public, anon, authenticated;

create trigger records_before_insert
before insert on public.records
for each row execute function public.records_before_insert();

-- 활동 소식(기본 제목)과 activity_status(REC-R9, R10)
create or replace function public.records_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.challenges%rowtype;
begin
  select * into v_c from public.challenges c where c.id = new.challenge_id;

  perform public.post_system_message(
    v_c.group_id,
    public.nickname_of(new.user_id) || '님이 ''' || v_c.title || ''' 기록을 남겼어요',
    'record', new.id, 'activity'
  );

  update public.profiles
     set activity_status = jsonb_build_object('challenge_id', new.challenge_id, 'captured_at', new.captured_at)
   where id = new.user_id;
  return new;
end
$$;
revoke execute on function public.records_after_insert() from public, anon, authenticated;

create trigger records_after_insert
after insert on public.records
for each row execute function public.records_after_insert();

-- ─── RLS ──────────────────────────────────────────────────────────────

-- 같은 그룹 멤버만(REC-R11). 나간 멤버가 남긴 기록도 보인다(REEL-R1).
create policy records_select on public.records
for select to authenticated
using (public.is_group_member(public.group_of_challenge(challenge_id)));

-- 본인 명의로만. 나머지 규칙은 records_before_insert가 판정한다. update·delete 정책 없음(REC-R12, 삭제는 M5 delete_record).
create policy records_insert on public.records
for insert to authenticated
with check (user_id = (select auth.uid()));

-- ─── 진행률(CHL-R7~R9, R16, R17) ──────────────────────────────────────

-- 연속 기록 일수: 오늘(종료된 챌린지는 종료일) 기록이 있으면 오늘부터, 없으면 어제부터 끊김 없이 이어진 day_key 수
create or replace function public.challenge_streak(p_challenge_id uuid, p_user_id uuid)
returns int
language sql
stable
security invoker
set search_path = ''
as $$
  with anchor as (
    select least(public.current_day_key(), c.end_date) as d
    from public.challenges c where c.id = p_challenge_id
  ),
  days as (
    select distinct r.day_key
    from public.records r, anchor a
    where r.challenge_id = p_challenge_id and r.user_id = p_user_id and r.day_key <= a.d
  ),
  start as (
    select case when exists (select 1 from days, anchor a where days.day_key = a.d) then a.d else a.d - 1 end as s
    from anchor a
  ),
  ordered as (
    select d.day_key, row_number() over (order by d.day_key desc) as rn
    from days d, start s
    where d.day_key <= s.s
  )
  select count(*)::int
  from ordered o, start s
  where o.day_key = s.s - (o.rn - 1)::int
$$;
revoke execute on function public.challenge_streak(uuid, uuid) from public, anon;
grant execute on function public.challenge_streak(uuid, uuid) to authenticated;

-- 한 참여자의 진행률 한 줄. security invoker라 records RLS(같은 그룹 멤버)를 그대로 따른다.
-- challenge_progress와 my_challenge_cards가 같이 쓴다.
create or replace function public.progress_row(p_challenge_id uuid, p_user_id uuid)
returns table (days int, streak int, rate numeric, spent numeric, remaining numeric, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with c as (
    select ch.type, ch.goal_value, ch.budget_amount,
           (select cf.key from public.challenge_fields cf where cf.id = ch.metric_field_id) as metric_key
    from public.challenges ch
    where ch.id = p_challenge_id
  ),
  agg as (
    select count(distinct r.day_key)::int as days,
           coalesce(sum((r."values" ->> c.metric_key)::numeric), 0) as metric_sum
    from c
    left join public.records r on r.challenge_id = p_challenge_id and r.user_id = p_user_id
    group by c.metric_key
  )
  select a.days,
         public.challenge_streak(p_challenge_id, p_user_id),
         case c.type
           when 'proof' then a.days / c.goal_value
           when 'accumulate' then a.metric_sum / c.goal_value
         end,
         case when c.type = 'budget' then a.metric_sum end,
         case when c.type = 'budget' then c.budget_amount - a.metric_sum end,
         case when c.type = 'accumulate' then a.metric_sum end
  from c, agg a
$$;
revoke execute on function public.progress_row(uuid, uuid) from public, anon;
grant execute on function public.progress_row(uuid, uuid) to authenticated;

-- 현재 참여자별 진행률. 참여를 취소한 사람은 빠진다(기록은 남음).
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
  order by cp.joined_at, cp.user_id
$$;
revoke execute on function public.challenge_progress(uuid) from public, anon;
grant execute on function public.challenge_progress(uuid) to authenticated;

-- ─── 하루 영상(REEL-R1, R2, R11) ──────────────────────────────────────

create or replace function public.day_reel(p_challenge_id uuid, p_user_id uuid, p_day_key date)
returns table (
  record_id uuid, video_path text, thumb_path text, duration_ms int,
  captured_at timestamptz, "values" jsonb, video_expired boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.video_path, r.thumb_path, r.duration_ms, r.captured_at, r."values", r.video_path is null
  from public.records r
  where r.challenge_id = p_challenge_id and r.user_id = p_user_id and r.day_key = p_day_key
  order by r.captured_at asc, r.id
$$;
revoke execute on function public.day_reel(uuid, uuid, date) from public, anon;
grant execute on function public.day_reel(uuid, uuid, date) to authenticated;

-- ─── Storage: records(비공개). 경로 {group_id}/{challenge_id}/{record_id}.mp4|.jpg ──

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('records', 'records', false, 6291456, array['video/mp4', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 업로드 경로가 {내가 지금 멤버인 그룹}/{그 그룹의 챌린지}/{uuid}.mp4|.jpg 인가
create or replace function public.records_object_path_ok(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_parts text[];
begin
  if p_name is null or p_name !~* ('^' || v_uuid || '/' || v_uuid || '/' || v_uuid || '\.(mp4|jpg)$') then
    return false;
  end if;
  v_parts := string_to_array(p_name, '/');
  return public.is_group_member(v_parts[1]::uuid)
     and public.group_of_challenge(v_parts[2]::uuid) is not distinct from v_parts[1]::uuid;
end
$$;
revoke execute on function public.records_object_path_ok(text) from public, anon;
grant execute on function public.records_object_path_ok(text) to authenticated;

-- 그 경로를 가리키는 records 행이 이미 있는가(저장이 끝난 기록의 파일은 덮어쓰지 못하게, REC-R12).
-- 경로 규칙상 파일 이름의 uuid가 기록 id라서(records_before_insert의 invalid_media_path) id로 찾는다.
create or replace function public.record_media_saved(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.records r
    where r.id = case
                   when split_part(p_name, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|jpg)$'
                   then left(split_part(p_name, '/', 3), 36)::uuid
                 end
      and (r.video_path = p_name or r.thumb_path = p_name)
  )
$$;
revoke execute on function public.record_media_saved(text) from public, anon;
grant execute on function public.record_media_saved(text) to authenticated;

-- 첫 폴더가 uuid 모양일 때만 멤버 여부를 본다(아니면 거부).
create policy records_objects_select on storage.objects
for select to authenticated
using (
  bucket_id = 'records'
  and case when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then public.is_group_member(((storage.foldername(name))[1])::uuid)
           else false end
);

create policy records_objects_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'records'
  and owner = (select auth.uid())
  and public.records_object_path_ok(name)
);

-- 재시도 업로드(덮어쓰기)용. 본인이 올린 파일이고, 그 경로의 기록이 아직 저장되지 않았을 때만(REC-R6 흐름 5단계, REC-R12).
create policy records_objects_update on storage.objects
for update to authenticated
using (
  bucket_id = 'records'
  and owner = (select auth.uid())
  and not public.record_media_saved(name)
)
with check (
  bucket_id = 'records'
  and owner = (select auth.uid())
  and public.records_object_path_ok(name)
  and not public.record_media_saved(name)
);

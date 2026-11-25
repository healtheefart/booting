-- 내 기록(10-my-records). MY-R1~R5
-- 세 RPC 모두 security definer: 그룹을 나간 뒤에도 내 기록은 남으므로(02-groups 결정) 현재 멤버십과 상관없이
-- 본인 기록(r.user_id = auth.uid())만 돌려준다. 다른 user_id를 받는 인자는 두지 않는다(MY-R1).
-- 내 제목은 cp.user_id = auth.uid() 조건의 left join으로 붙인다(참여 취소했으면 null, 행이 늘지 않음).
-- Storage 본인 읽기 정책(나간 그룹의 내 클립 서명)은 20261123000303_records_owner_select.sql에 있다(결정 #16).

-- 조회 인덱스: 목록 커서 정렬(MY-R2), 월·날짜 조회(MY-R3, R4)
create index records_user_captured_idx on public.records (user_id, captured_at desc, id desc);
create index records_user_day_idx on public.records (user_id, day_key);

-- 챌린지 입력 항목 [{key,label,kind,unit,sort_order}] (sort_order 순)
create or replace function public.my_records_fields_of(p_challenge_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('key', f.key, 'label', f.label, 'kind', f.kind, 'unit', f.unit, 'sort_order', f.sort_order)
      order by f.sort_order, f.key
    ),
    '[]'::jsonb
  )
  from public.challenge_fields f
  where f.challenge_id = p_challenge_id
$$;
-- 내부용: 앱에서 직접 부르지 않는다(세 RPC 안에서만 쓴다).
revoke execute on function public.my_records_fields_of(uuid) from public, anon, authenticated;

-- ─── 목록: 최신순 커서 페이지(MY-R2) ──────────────────────────────────
-- 정렬 (captured_at, id) desc. 커서(마지막 행의 captured_at, id)보다 앞선 행만. p_limit은 1~50으로 자른다(null이면 50).
-- 주의: p_cursor_id가 null이고 p_cursor_captured_at만 오면 captured_at < 커서로만 거르므로,
-- 앞 페이지 마지막 행과 같은 captured_at인 다른 행이 빠질 수 있다. 앱은 항상 두 값을 함께 넘긴다.
create or replace function public.my_records_page(p_cursor_captured_at timestamptz, p_cursor_id uuid, p_limit int)
returns table (
  record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text,
  captured_at timestamptz, day_key date, "values" jsonb, fields jsonb, thumb_path text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 50);
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  return query
  select r.id, r.challenge_id, c.group_id, g.name, c.title, cp.custom_title, c.icon,
         r.captured_at, r.day_key, r."values", public.my_records_fields_of(c.id), r.thumb_path
  from public.records r
  join public.challenges c on c.id = r.challenge_id
  join public.groups g on g.id = c.group_id
  left join public.challenge_participants cp on cp.challenge_id = r.challenge_id and cp.user_id = v_uid
  where r.user_id = v_uid
    and (
      p_cursor_captured_at is null
      or (p_cursor_id is null and r.captured_at < p_cursor_captured_at)
      or (p_cursor_id is not null and (r.captured_at, r.id) < (p_cursor_captured_at, p_cursor_id))
    )
  order by r.captured_at desc, r.id desc
  limit v_limit;
end
$$;
revoke execute on function public.my_records_page(timestamptz, uuid, int) from public, anon;
grant execute on function public.my_records_page(timestamptz, uuid, int) to authenticated;

-- ─── 캘린더: 달의 날짜별 챌린지(MY-R3) ─────────────────────────────────
-- p_month가 속한 달의 첫날~마지막 날 day_key. (day_key, challenge_id)마다 한 행.
-- 정렬: day_key asc, 같은 날은 그 챌린지의 그날 첫 captured_at asc.
create or replace function public.my_records_by_month(p_month date)
returns table (day_key date, challenge_id uuid, icon text, record_count int)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  return query
  select r.day_key, r.challenge_id, c.icon, count(*)::int
  from public.records r
  join public.challenges c on c.id = r.challenge_id
  where r.user_id = v_uid
    and r.day_key between v_from and v_to
  group by r.day_key, r.challenge_id, c.icon
  order by r.day_key asc, min(r.captured_at) asc, r.challenge_id;
end
$$;
revoke execute on function public.my_records_by_month(date) from public, anon;
grant execute on function public.my_records_by_month(date) to authenticated;

-- ─── 날짜 상세: 그날 내 클립(MY-R4, R5) ────────────────────────────────
-- 모든 챌린지의 그날 기록을 captured_at asc로. 보관 기간이 지나면 video_path null, video_expired true.
create or replace function public.my_day_clips(p_day date)
returns table (
  record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text,
  captured_at timestamptz, "values" jsonb, fields jsonb, video_path text, thumb_path text, duration_ms int,
  video_expired boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  return query
  select r.id, r.challenge_id, c.group_id, g.name, c.title, cp.custom_title, c.icon,
         r.captured_at, r."values", public.my_records_fields_of(c.id), r.video_path, r.thumb_path, r.duration_ms,
         r.video_path is null
  from public.records r
  join public.challenges c on c.id = r.challenge_id
  join public.groups g on g.id = c.group_id
  left join public.challenge_participants cp on cp.challenge_id = r.challenge_id and cp.user_id = v_uid
  where r.user_id = v_uid
    and r.day_key = p_day
  order by r.captured_at asc, r.id;
end
$$;
revoke execute on function public.my_day_clips(date) from public, anon;
grant execute on function public.my_day_clips(date) to authenticated;

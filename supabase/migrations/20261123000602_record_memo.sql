-- 영상 위 메모(REC-R18, REEL-R4, ADR-0032). 영상 파일에 새기지 않고 records.memo에 따로 둔다.
-- 기록 행의 한 칼럼이라 기존 records_select(같은 그룹 멤버, 차단·신고 숨김 거르기)를 그대로 따른다. 새 정책은 없다.
-- update 정책이 없어 저장 뒤 바꿀 수 없다(REC-R12).

-- 앱이 앞뒤 공백을 지워 보낸다. DB는 공백뿐인 메모와 40자 초과를 거부한다(앱 검증은 편의용, core-beliefs 7).
alter table public.records
  add column memo text null
  constraint records_memo_check check (
    memo is null
    or (char_length(memo) <= 40 and char_length(btrim(memo, E' \t\n\r　')) >= 1)
  );

-- ─── 하루 영상: 반환에 memo 추가(REEL-R1, R2, R4, R11) ────────────────────
-- 반환형이 바뀌어 drop 뒤 다시 만든다. 20261123000005_records.sql 정의를 그대로 옮기고 memo만 더했다.
drop function public.day_reel(uuid, uuid, date);
create function public.day_reel(p_challenge_id uuid, p_user_id uuid, p_day_key date)
returns table (
  record_id uuid, video_path text, thumb_path text, duration_ms int,
  captured_at timestamptz, "values" jsonb, video_expired boolean, memo text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.video_path, r.thumb_path, r.duration_ms, r.captured_at, r."values", r.video_path is null, r.memo
  from public.records r
  where r.challenge_id = p_challenge_id and r.user_id = p_user_id and r.day_key = p_day_key
  order by r.captured_at asc, r.id
$$;
revoke execute on function public.day_reel(uuid, uuid, date) from public, anon;
grant execute on function public.day_reel(uuid, uuid, date) to authenticated;

-- ─── 날짜 상세: 그날 내 클립에 memo 추가(MY-R4, R5) ──────────────────────
-- 20261123000301_my_records.sql 정의를 그대로 옮기고 memo만 더했다. 본인 기록만(r.user_id = auth.uid()).
drop function public.my_day_clips(date);
create function public.my_day_clips(p_day date)
returns table (
  record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text,
  captured_at timestamptz, "values" jsonb, fields jsonb, video_path text, thumb_path text, duration_ms int,
  video_expired boolean, memo text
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
         r.video_path is null, r.memo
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

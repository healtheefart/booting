-- 멤버별 하루 목록 데이터(REEL-R14 챌린지 하루 목록, REEL-R15 그룹 하루 목록, REEL-R16 공통).
-- p_challenge_id가 있으면 그 챌린지 범위, null이면 그 그룹 모든 챌린지 범위.
-- 한 행 = 한 기록. 그날 볼 수 있는 기록이 없는 지금 참여자·멤버는 record_id null 행 하나로 나온다.
-- security invoker라 records_select(같은 그룹 현재 멤버, 차단·신고 숨김 거르기, 20261123000414)와
-- challenges·group_members·challenge_participants_public·public_profiles의 기존 권한을 그대로 탄다.
-- 비멤버는 모든 원천이 0행이라 결과도 0행이다. custom_title(개인 제목)은 돌려주지 않는다(REEL-R15).
--
-- 순서(REEL-R16): 기록 있는 사람을 가장 최근 기록 순으로 위에, 없는 사람을 아래에(닉네임 순).
-- 한 사람 안에서는 captured_at 오름차순(REEL-R14·R15).
-- "left": 그룹 범위는 지금 그룹 멤버가 아님(나감), 챌린지 범위는 지금 그 챌린지 참여자가 아님(참여 취소 또는 나감).
create function public.member_day_clips(p_group_id uuid, p_challenge_id uuid, p_day_key date)
returns table (
  user_id uuid,
  display_name text,
  "left" boolean,
  record_id uuid,
  challenge_id uuid,
  challenge_title text,
  challenge_icon text,
  captured_at timestamptz,
  video_path text,
  thumb_path text,
  memo text,
  "values" jsonb,
  fields jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  with vis as (
    select r.id, r.user_id, r.challenge_id, r.captured_at, r.video_path, r.thumb_path, r.memo, r."values",
           c.title, c.icon
    from public.records r
    join public.challenges c on c.id = r.challenge_id
    where c.group_id = p_group_id
      and r.day_key = p_day_key
      and (p_challenge_id is null or r.challenge_id = p_challenge_id)
  ),
  current_people as (
    -- 그룹 범위: 지금 그룹 멤버
    select gm.user_id
    from public.group_members gm
    where p_challenge_id is null and gm.group_id = p_group_id and gm.left_at is null
    union
    -- 챌린지 범위: 지금 그룹 멤버인 그 챌린지 참여자
    select cp.user_id
    from public.challenge_participants_public cp
    join public.challenges c on c.id = cp.challenge_id
    join public.group_members gm on gm.group_id = c.group_id and gm.user_id = cp.user_id and gm.left_at is null
    where p_challenge_id is not null and cp.challenge_id = p_challenge_id and c.group_id = p_group_id
  ),
  people as (
    -- 차단한 사람은 기록 없음 행으로도 나오지 않는다(SOC-R12). 기록은 records_select가 이미 걸렀다.
    select cp.user_id from current_people cp where not public.is_blocked_by_me(cp.user_id)
    union
    select v.user_id from vis v
  )
  select
    p.user_id,
    pp.nickname,
    not exists (select 1 from current_people cp where cp.user_id = p.user_id),
    v.id,
    v.challenge_id,
    v.title,
    v.icon,
    v.captured_at,
    v.video_path,
    v.thumb_path,
    v.memo,
    v."values",
    case when v.id is null then null else (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('key', f.key, 'label', f.label, 'kind', f.kind, 'unit', f.unit, 'options', f.options)
          order by f.sort_order, f.key
        ),
        '[]'::jsonb
      )
      from public.challenge_fields f
      where f.challenge_id = v.challenge_id
    ) end
  from people p
  left join vis v on v.user_id = p.user_id
  left join public.public_profiles pp on pp.id = p.user_id
  order by max(v.captured_at) over (partition by p.user_id) desc nulls last,
           pp.nickname nulls last, p.user_id, v.captured_at, v.id
$$;

revoke all on function public.member_day_clips(uuid, uuid, date) from public, anon;
grant execute on function public.member_day_clips(uuid, uuid, date) to authenticated;

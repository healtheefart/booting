-- 영상·썸네일 1년 보관 정리(05-records REC-R16, REEL-R11, ADR-0007)
-- 촬영 시각(captured_at) + 1년이 지난 기록의 파일 경로를 storage_deletions에 넣고(purge-storage가 지움),
-- 기록 행은 남긴다. values·progress는 그대로, day_reel은 video_path null로 video_expired를 true로 돌려준다.
-- 서버 전용(cron이 postgres 역할로 부른다). 다시 불러도 이미 정리된 기록은 건드리지 않는다.
create or replace function public.expire_record_media()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_count int;
begin
  with due as (
    select r.id, r.video_path, r.thumb_path
    from public.records r
    where r.captured_at < v_now - interval '1 year'
      and r.media_expired_at is null
    for update
  ),
  queued as (
    insert into public.storage_deletions (bucket, path, is_prefix)
    select 'records', p, false
    from due, lateral (values (due.video_path), (due.thumb_path)) as t (p)
    where p is not null
    returning 1
  ),
  upd as (
    update public.records r
       set video_path = null, thumb_path = null, media_expired_at = v_now
      from due
     where r.id = due.id
    returning 1
  )
  select count(*)::int into v_count from upd;
  return v_count;
end
$$;
revoke execute on function public.expire_record_media() from public, anon, authenticated;
grant execute on function public.expire_record_media() to service_role;

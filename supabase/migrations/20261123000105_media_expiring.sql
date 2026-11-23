-- 영상 만료 예고(05-records, REC-R17). pg_cron이 매달 1일 10:00 KST에 부른다(등록은 Task 12).
-- 사용자마다 30일 안에 보관 기간(1년)이 끝나는 영상 수를 세어 push_outbox에 1행 넣는다.
-- 같은 사용자에게 이번 KST 달에 이미 넣었으면 건너뛴다(cron 재시도·중복 실행 대비).
-- 그룹을 나갔어도 본인 영상이면 보낸다. chat_muted는 보지 않는다(ADR-0008).

create or replace function public.notify_media_expiring()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_month_start timestamptz := date_trunc('month', v_now at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_count int;
begin
  -- 같은 시각에 두 번 불려도 한 번만 넣게 줄 세운다.
  perform pg_advisory_xact_lock(hashtext('notify_media_expiring'));

  with targets as (
    select r.user_id, count(*)::int as n, min(r.day_key) as first_day
    from public.records r
    where r.media_expired_at is null
      and r.video_path is not null
      and r.captured_at + interval '1 year' <= v_now + interval '30 days'
    group by r.user_id
  ),
  inserted as (
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data)
    select t.user_id, null, 'media_expiring', null, '부팅',
           '영상 ' || t.n || '개가 곧 사라져요. 필요하면 저장해 주세요',
           jsonb_build_object('kind', 'media_expiring', 'dayKey', t.first_day::text)
    from targets t
    where not exists (
      select 1 from public.push_outbox o
      where o.user_id = t.user_id and o.kind = 'media_expiring' and o.created_at >= v_month_start
    )
    returning 1
  )
  select count(*)::int into v_count from inserted;
  return v_count;
end
$$;
revoke execute on function public.notify_media_expiring() from public, anon, authenticated;
grant execute on function public.notify_media_expiring() to service_role;

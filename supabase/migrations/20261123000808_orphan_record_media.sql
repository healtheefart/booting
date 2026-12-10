-- 저장이 거부돼 어느 행도 가리키지 않는 records 버킷 파일 정리(#295).
-- 기기 대기열은 Storage에 먼저 올리고 행을 저장한다. 저장이 거부되면(기록 제한·기간 밖, 쪽지 답장 기한 지남·나감·차단)
-- 그 파일을 가리키는 행이 없어 1년 정리(expire_record_media)·탈퇴 정리(delete_account_data)에 걸리지 않는다.
-- 기록·쪽지 답장은 찍은 시각 + 24시간이 지나면 저장이 거부되므로, 마지막으로 올린(덮어쓴) 지 48시간이 지났는데
-- 행이 가리키지 않는 파일은 다시 저장될 수 없다. 그 파일을 storage_deletions에 넣고 purge-storage가 지운다.
-- 48시간 = 24시간 저장 한도 + 기기 시계 오차·재시도 여유(결정: fix-295-orphan-cleanup A안).
-- 번호: note_recipients(000805)와 마지막 register_cron_jobs 정의(000804) 뒤에 와야 해서 8xx 구간에 둔다.

create or replace function public.queue_orphan_record_media()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz := public.app_now() - interval '48 hours';
  v_count int;
begin
  with referenced as (
    select r.video_path as p from public.records r where r.video_path is not null
    union all
    select r.thumb_path from public.records r where r.thumb_path is not null
    union all
    select nr.video_path from public.note_recipients nr where nr.video_path is not null
  ),
  pending as (
    select d.path, d.is_prefix
    from public.storage_deletions d
    where d.bucket = 'records' and d.done_at is null
  ),
  ins as (
    insert into public.storage_deletions (bucket, path, is_prefix)
    select 'records', o.name, false
    from storage.objects o
    where o.bucket_id = 'records'
      and coalesce(o.updated_at, o.created_at) < v_cutoff
      and not exists (select 1 from referenced x where x.p = o.name)
      -- 이미 지우기로 예약된 파일(같은 경로 또는 방·챌린지 폴더 통째)은 다시 넣지 않는다
      and not exists (
        select 1 from pending d
        where d.path = o.name
           or (d.is_prefix and left(o.name, char_length(d.path)) = d.path)
      )
    returning 1
  )
  select count(*)::int into v_count from ins;
  return v_count;
end
$$;
revoke execute on function public.queue_orphan_record_media() from public, anon, authenticated;
grant execute on function public.queue_orphan_record_media() to service_role;

-- ─── 예약 작업 등록 ───────────────────────────────────────────────────

-- 20261123000804와 같다. queue-orphan-record-media(매일 1번)만 더했다(여덟 작업).
-- 호스팅에서는 머지 뒤 운영자가 `select public.register_cron_jobs();`를 다시 실행해야 등록된다.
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
  -- 매일 19:45 UTC(= 04:45 KST): 저장이 거부된 records 버킷 파일 정리 예약(#295)
  execute $q$select cron.schedule('queue-orphan-record-media', '45 19 * * *', 'select public.queue_orphan_record_media()')$q$;
  return 8;
end
$$;
revoke execute on function public.register_cron_jobs() from public, anon, authenticated;
grant execute on function public.register_cron_jobs() to service_role;

-- pg_cron이 있는 호스팅에서는 바로 등록한다(같은 이름이면 바꿔 쓰므로 여러 번 불러도 작업이 늘지 않는다).
-- PGlite·로컬에는 확장이 없어 0을 돌려주고 아무것도 하지 않는다.
select public.register_cron_jobs();

-- pg_cron 작업 등록(03-chat·05-records·07-care, M2 Task 12). CHAT-R8, R11, REC-R17, #38
-- pg_cron이 있는 호스팅에서만 등록한다. PGlite·로컬에는 확장이 없으니 아무것도 하지 않고 0을 돌려준다.
--   send-push-every-minute  매분      kick_send_push(): 바로 보내기에서 빠진 행과 되돌린 행을 다시 보냄
--   notify-media-expiring   매달 1일 10:00 KST(01:00 UTC): 영상 만료 예고
--   care-tick               매분      챙겨주기 다시 알리기·미확인 판정(M3 205와 같은 이름·명령이라 덮어씀)
-- 마이그레이션은 한 번만 돌아서, pg_cron을 나중에 켜면 작업이 빠진다(#38). 그때는 운영자가
-- `select public.register_cron_jobs();`를 SQL 편집기에서 다시 실행한다. 같은 이름이면 pg_cron이 바꿔 쓰므로 여러 번 불러도 작업이 늘지 않는다.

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
  execute $q$select cron.schedule('care-tick', '* * * * *', 'select public.care_tick()')$q$;
  return 3;
end
$$;
revoke execute on function public.register_cron_jobs() from public, anon, authenticated;
grant execute on function public.register_cron_jobs() to service_role;

select public.register_cron_jobs();

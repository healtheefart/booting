-- M5 예약 작업(REC-R16, GRP-R14). pg_cron이 있는 호스팅에서만 등록한다. PGlite·로컬에는 없으니 건너뛴다.
-- 등록은 M2의 public.register_cron_jobs()에 합쳤다(다섯 작업: M2 세 개 + 아래 두 개). 운영자가 pg_cron을 나중에 켜면 `select public.register_cron_jobs();`를 다시 실행한다.
--   purge-storage        5분마다: storage_deletions 처리 Edge Function 깨우기(kick_purge_storage)
--   expire-record-media  매일 19:30 UTC(= 04:30 KST): 1년 지난 영상 정리
-- 같은 이름으로 다시 등록하면 pg_cron이 기존 작업을 바꾼다(care_cron과 같음, 재실행해도 작업이 늘지 않음).
-- URL·비밀 값은 마이그레이션·cron 명령에 넣지 않고 Vault(purge_storage_url, purge_storage_secret)에서 읽는다.

-- pg_net과 Vault가 있을 때만 purge-storage를 부른다(kick_send_push와 같은 방식). 실패해도 다음 주기에 다시 부른다.
create or replace function public.kick_purge_storage()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (
    select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'net' and p.proname = 'http_post'
  ) or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;

  begin
    execute $q$
      select (select decrypted_secret from vault.decrypted_secrets where name = 'purge_storage_url'),
             (select decrypted_secret from vault.decrypted_secrets where name = 'purge_storage_secret')
    $q$ into v_url, v_secret;
    if v_url is null or v_secret is null then
      return;
    end if;
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2)'
    using v_url, jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret);
  exception when others then
    raise warning 'kick_purge_storage failed: %', sqlstate;
  end;
end
$$;
revoke execute on function public.kick_purge_storage() from public, anon, authenticated;
grant execute on function public.kick_purge_storage() to service_role;

-- M2 000107의 register_cron_jobs()를 다섯 작업 전체로 다시 만든다(pg_cron을 나중에 켜고 운영자가 다시 실행해도 M5 작업이 빠지지 않게).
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
  execute $q$select cron.schedule('purge-storage', '*/5 * * * *', 'select public.kick_purge_storage()')$q$;
  execute $q$select cron.schedule('expire-record-media', '30 19 * * *', 'select public.expire_record_media()')$q$;
  return 5;
end
$$;
revoke execute on function public.register_cron_jobs() from public, anon, authenticated;
grant execute on function public.register_cron_jobs() to service_role;

select public.register_cron_jobs();

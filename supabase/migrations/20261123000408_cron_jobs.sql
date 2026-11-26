-- M5 예약 작업(REC-R16, GRP-R14). pg_cron이 있는 호스팅에서만 등록한다. PGlite·로컬에는 없으니 건너뛴다.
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

do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule('purge-storage', '*/5 * * * *', 'select public.kick_purge_storage()');
    perform cron.schedule('expire-record-media', '30 19 * * *', 'select public.expire_record_media()');
  else
    raise notice 'pg_cron 없음: purge-storage, expire-record-media 작업을 등록하지 않음';
  end if;
end
$$;

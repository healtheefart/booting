-- 챙겨주기 pg_cron 등록(07-care, Task 8). CARE-R2, R3, R5, R10
-- pg_cron이 있는 호스팅에서만 등록한다. PGlite·로컬에는 확장이 없으니 아무것도 하지 않는다.
--   care-tick               매분: 반복 발송(care_dispatch_due) → 미확인 판정(care_mark_missed)
--   care-generate-tomorrow  매일 03:00 UTC(= KST 12:00): active·enabled 알림의 지금~KST 모레 00:00 인스턴스 생성
-- 같은 이름으로 다시 등록하면 pg_cron이 기존 작업을 바꾼다(재실행해도 작업이 늘지 않음).
-- 두 함수 모두 authenticated·anon에서 실행 권한을 뺐다. cron은 postgres 역할로 돈다.

do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule('care-tick', '* * * * *', 'select public.care_tick()');
    perform cron.schedule('care-generate-tomorrow', '0 3 * * *', 'select public.care_generate_tomorrow()');
  else
    -- 호스팅에서 pg_cron을 켜기 전에 적용되면 작업이 조용히 빠지므로 알린다(PGlite·로컬에서는 정상)
    raise notice 'pg_cron 없음: care-tick, care-generate-tomorrow 작업을 등록하지 않음';
  end if;
end
$$;

-- 챙겨주기 pg_cron 등록(07-care, Task 8, ADR-0021). CARE-R2, R3, R5
-- pg_cron이 있는 호스팅에서만 등록한다. PGlite·로컬에는 확장이 없으니 아무것도 하지 않는다.
--   care-tick  매분: 다시 알리기(care_dispatch_due) → 미확인 판정(care_mark_missed)
-- 첫 알림은 send_care가 바로 push_outbox에 넣으므로 cron이 없다. 일정이 없어 일일 생성 작업도 없다(ADR-0021).
-- 같은 이름으로 다시 등록하면 pg_cron이 기존 작업을 바꾼다(재실행해도 작업이 늘지 않음).
-- care_tick은 authenticated·anon에서 실행 권한을 뺐다. cron은 postgres 역할로 돈다.

do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule('care-tick', '* * * * *', 'select public.care_tick()');
  else
    -- 호스팅에서 pg_cron을 켜기 전에 적용되면 작업이 조용히 빠지므로 알린다(PGlite·로컬에서는 정상)
    raise notice 'pg_cron 없음: care-tick 작업을 등록하지 않음';
  end if;
end
$$;

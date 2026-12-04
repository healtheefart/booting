-- 3초 고정 녹화(REC-R2, M7-T1, ADR-0036): records.duration_ms를 2500~3500ms만 받는다(원칙 7).
-- 앱은 3초(3000ms)에 저절로 멈추고, 녹화기 오차 여유로 ±500ms를 둔다.
-- 이미 저장된 2~5초 기록은 그대로 두고(not valid) 새로 넣는 기록부터 검사한다.
alter table public.records drop constraint if exists records_duration_ms_check;
alter table public.records
  add constraint records_duration_ms_check check (duration_ms between 2500 and 3500) not valid;

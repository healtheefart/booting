-- 정책 없는 두 테이블에 "모두 거부" 정책을 둔다(RLS 전수 테스트 기준: 모든 public 테이블은 RLS on + 정책 1개 이상).
-- 동작은 바뀌지 않는다. 이미 anon·authenticated 권한을 회수했고 RLS도 켜져 있어 앱은 접근할 수 없다.
-- 접근은 service_role(RLS 우회)과 security definer 함수만 한다.

create policy push_outbox_deny_all on public.push_outbox
  for all to anon, authenticated using (false) with check (false);

create policy storage_deletions_deny_all on public.storage_deletions
  for all to anon, authenticated using (false) with check (false);

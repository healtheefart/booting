-- 앱 역할의 public 표 truncate·references·trigger 권한 회수(#41, 심층 방어).
-- RLS는 TRUNCATE를 막지 않는다. 지금은 PostgREST로 부를 길이 없지만, 기본 권한으로 남아 있던 것을 없앤다.
-- 이 단계의 마지막 번호로 둔다. 기본 권한도 함께 바꿔 이 마이그레이션을 실행한 역할이 앞으로 만드는 표에도 적용된다.
-- 회수가 빠진 표가 생기면 rls-coverage.test.ts의 SEC 전수 테스트가 잡는다.

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

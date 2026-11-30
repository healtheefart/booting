-- 앱 역할의 public 표 MAINTAIN 권한 회수(#138, 심층 방어).
-- MAINTAIN(LOCK TABLE·REINDEX·CLUSTER·VACUUM FULL 등)은 PostgreSQL 17에서 생긴 권한이라 #41(20261123000411)에서 빠졌다.
-- 16 이하에서는 문법 오류이므로 서버 버전이 17 이상일 때만 실행한다. 호스팅 버전과 무관하게 배포할 수 있다.
-- 기본 권한도 함께 바꿔 이 마이그레이션을 실행한 역할이 앞으로 만드는 표에도 적용된다.
-- 다른 역할(supabase_admin 등) 소유 기본 권한은 여기서 바꾸지 않는다.
-- 회수가 빠진 표가 생기면 rls-coverage.test.ts의 MAINTAIN SEC 테스트가 잡는다(information_schema에는 보이지 않아 aclexplode로 본다).

do $$
begin
  if current_setting('server_version_num')::int >= 170000 then
    execute 'revoke maintain on all tables in schema public from anon, authenticated';
    execute 'alter default privileges in schema public revoke maintain on tables from anon, authenticated';
  else
    -- 16 이하에서 적용되면 나중에 17 이상으로 올려도 이 마이그레이션은 다시 돌지 않는다. 그때 같은 회수를 다시 실행한다.
    raise notice 'MAINTAIN 회수 건너뜀: PostgreSQL 17 미만(server_version_num=%)', current_setting('server_version_num');
  end if;
end
$$;

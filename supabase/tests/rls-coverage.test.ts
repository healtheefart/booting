import { createTestDb, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

it('RLS: public 스키마 모든 테이블이 RLS on이고 정책 1개 이상', async () => {
  const r = await db.admin.query<{ relname: string }>(
    `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and (not c.relrowsecurity
            or not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname))
     order by c.relname`,
  );
  expect(r.rows.map((row) => row.relname)).toEqual([]);
});

it('SEC: anon·authenticated는 public 테이블에 TRUNCATE·REFERENCES·TRIGGER 권한이 없음', async () => {
  // RLS는 TRUNCATE를 막지 않는다(#41). 뷰를 포함한 public 스키마의 모든 표를 전수로 본다.
  const r = await db.admin.query<{ grantee: string; table_name: string; privilege_type: string }>(
    `select grantee, table_name, privilege_type from information_schema.role_table_grants
     where table_schema = 'public'
       and grantee in ('anon', 'authenticated')
       and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')
     order by table_name, grantee, privilege_type`,
  );
  expect(r.rows).toEqual([]);
});

it('SEC: 앞으로 public에 만드는 표에도 anon·authenticated의 TRUNCATE·REFERENCES·TRIGGER 기본 권한이 없음', async () => {
  await db.admin.exec(`create table public.sec_default_priv_probe (id int primary key)`);
  try {
    const r = await db.admin.query<{ grantee: string; privilege_type: string }>(
      `select grantee, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and table_name = 'sec_default_priv_probe'
         and grantee in ('anon', 'authenticated')
         and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')`,
    );
    expect(r.rows).toEqual([]);
  } finally {
    await db.admin.exec(`drop table public.sec_default_priv_probe`);
  }
});

// MAINTAIN(PG17+, LOCK TABLE·REINDEX·CLUSTER·VACUUM FULL)은 information_schema에 보이지 않아 aclexplode로 본다(#138).
const maintainGrantsSql = (relFilter: string) =>
  `select c.relname, r.rolname as grantee
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   cross join lateral aclexplode(c.relacl) a
   join pg_roles r on r.oid = a.grantee
   where n.nspname = 'public' and ${relFilter}
     and r.rolname in ('anon', 'authenticated')
     and a.privilege_type = 'MAINTAIN'
   order by c.relname, r.rolname`;

it('SEC: anon·authenticated는 public 표에 MAINTAIN 권한이 없음', async () => {
  const r = await db.admin.query<{ relname: string; grantee: string }>(
    maintainGrantsSql(`c.relkind in ('r', 'v', 'm', 'p', 'f')`),
  );
  expect(r.rows).toEqual([]);
});

it('SEC: 앞으로 public에 만드는 표에도 anon·authenticated의 MAINTAIN 기본 권한이 없음', async () => {
  await db.admin.exec(`create table public.sec_maintain_probe (id int primary key)`);
  try {
    const r = await db.admin.query<{ relname: string; grantee: string }>(
      maintainGrantsSql(`c.relname = 'sec_maintain_probe'`),
    );
    expect(r.rows).toEqual([]);
  } finally {
    await db.admin.exec(`drop table public.sec_maintain_probe`);
  }
});

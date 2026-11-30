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

// 확장(extension)이 만든 표는 RLS가 꺼진 채 생기고, 확장 스크립트의 권한 부여나 설치 역할의 기본 권한이 적용돼
// postgres의 기본 권한 회수가 닿지 않을 수 있다(#164). 확장은 extensions 스키마에 켠다.
// public에 확장 자체나 확장 소속 객체(pg_depend deptype 'e')가 있으면 잡는다.
// PostgREST가 내보내는 대상(표·뷰 등 pg_class, 함수 pg_proc, 타입 pg_type)만 본다. 연산자는 결국 함수를 부르므로 함수 쪽에서 잡힌다.
const extensionObjectsInPublicSql = `
  select e.extname, pg_describe_object(d.classid, d.objid, d.objsubid) as object
  from pg_depend d
  join pg_extension e on d.refclassid = 'pg_extension'::regclass and d.refobjid = e.oid
  where d.deptype = 'e'
    and (
      (d.classid = 'pg_class'::regclass
        and exists (select 1 from pg_class c where c.oid = d.objid and c.relnamespace = 'public'::regnamespace))
      or (d.classid = 'pg_proc'::regclass
        and exists (select 1 from pg_proc p where p.oid = d.objid and p.pronamespace = 'public'::regnamespace))
      or (d.classid = 'pg_type'::regclass
        and exists (select 1 from pg_type t where t.oid = d.objid and t.typnamespace = 'public'::regnamespace))
    )
  union all
  -- 확장 자체가 public에 설치된 경우. PGlite의 기본 확장(plpgsql)은 옮길 수 없어 이 분기는 프로브로 검증하지 못한다.
  select e.extname, 'extension ' || e.extname || ' in schema public' as object
  from pg_extension e
  where e.extnamespace = 'public'::regnamespace
  order by 1, 2`;

it('SEC: public 스키마에 확장이나 확장 소속 객체가 없음(확장은 extensions 스키마에 켠다)', async () => {
  const r = await db.admin.query<{ extname: string; object: string }>(extensionObjectsInPublicSql);
  expect(r.rows).toEqual([]);
});

it('SEC: 확장 소속 객체 검사는 public에 확장이 만든 표·함수가 생기면 잡는다', async () => {
  // 실제 확장 설치 대신, 빈 표와 함수를 기본 확장(plpgsql)에 소속시켜 확장이 public에 객체를 만든 상황을 흉내 낸다.
  await db.admin.exec(`create table public.sec_extension_probe (id int primary key)`);
  await db.admin.exec(`create function public.sec_extension_probe_fn() returns int language sql as 'select 1'`);
  try {
    await db.admin.exec(`alter extension plpgsql add table public.sec_extension_probe`);
    await db.admin.exec(`alter extension plpgsql add function public.sec_extension_probe_fn()`);
    const r = await db.admin.query<{ extname: string; object: string }>(extensionObjectsInPublicSql);
    // 표와 함께 생기는 행 타입(type sec_extension_probe 등)도 확장 소속으로 잡힌다.
    expect(r.rows).toEqual(
      expect.arrayContaining([
        { extname: 'plpgsql', object: 'table sec_extension_probe' },
        { extname: 'plpgsql', object: 'type sec_extension_probe' },
        { extname: 'plpgsql', object: 'function sec_extension_probe_fn()' },
      ]),
    );
  } finally {
    // 확장 소속 객체는 바로 drop할 수 없어 소속을 먼저 푼다. 소속되지 않았으면 drop이 실패하므로 각각 감싼다.
    for (const sql of [
      `alter extension plpgsql drop table public.sec_extension_probe`,
      `alter extension plpgsql drop function public.sec_extension_probe_fn()`,
    ]) {
      await db.admin.exec(sql).catch(() => undefined);
    }
    await db.admin.exec(`drop table public.sec_extension_probe`);
    await db.admin.exec(`drop function public.sec_extension_probe_fn()`);
  }
});

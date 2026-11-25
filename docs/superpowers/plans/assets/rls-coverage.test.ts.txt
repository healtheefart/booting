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

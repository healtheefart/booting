/**
 * 챙겨주기 cron 등록(07-care, Task 8). pg_cron이 없는 PGlite에서는 마이그레이션이 아무것도 하지 않아야 한다.
 * 실제 등록과 1분 주기 발송은 호스팅에서 확인한다(계획 Task 8 Step 3, HUMAN-GATE).
 */
import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe('care cron', () => {
  it('CARE-R2: pg_cron이 없으면 care_cron 마이그레이션은 cron 작업을 만들지 않음', async () => {
    const ext = await db.admin.query(`select 1 from pg_catalog.pg_extension where extname = 'pg_cron'`);
    expect(ext.rows).toHaveLength(0);
    const schema = await db.admin.query(`select 1 from pg_catalog.pg_namespace where nspname = 'cron'`);
    expect(schema.rows).toHaveLength(0);
  });

  it('CARE-R10: cron이 부르는 care_generate_tomorrow는 authenticated·anon이 실행할 수 없음', async () => {
    const u = await db.createUser({ nickname: '엄마', onboarded: true });
    const sql = 'select public.care_generate_tomorrow()';
    expect(await pgErrorCode(db.as(u, (q) => q.query(sql)))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query(sql)))).toBe('42501');
  });
});

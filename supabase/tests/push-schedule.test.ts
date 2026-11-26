/**
 * pg_cron 작업 등록(M2 Task 12 Step 1·7, #38). PGlite에는 pg_cron이 없으므로 "없으면 오류 없이 0"과 권한만 본다.
 * 호스팅에서 실제로 등록되는지는 Task 12 Step 3 게이트(cron.job 조회)에서 확인한다.
 */
import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe('register_cron_jobs', () => {
  it('CHAT-R11: PGlite에서 register_cron_jobs는 오류 없이 0', async () => {
    const admin = await db.admin.query<{ n: number }>('select public.register_cron_jobs() as n');
    expect(admin.rows[0]!.n).toBe(0);
    const service = await db.asService((q) => q.query<{ n: number }>('select public.register_cron_jobs() as n'));
    expect(service.rows[0]!.n).toBe(0);
  });

  it('AUTH-R10: authenticated는 register_cron_jobs 실행 권한 없음', async () => {
    const uid = await db.createUser({ onboarded: true });
    expect(await pgErrorCode(db.as(uid, (q) => q.query('select public.register_cron_jobs()')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.register_cron_jobs()')))).toBe('42501');
  });
});

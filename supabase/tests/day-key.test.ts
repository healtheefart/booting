import cases from '@/supabase/tests/fixtures/day-key-cases.json';

import { createTestDb, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterEach(async () => {
  await db.setNow(null);
});
afterAll(async () => {
  await db.close();
});

describe('day_key_of (앱·DB 공용 케이스)', () => {
  it.each(cases)('REC-R8: $name', async ({ captured_at, day_key }) => {
    const r = await db.admin.query<{ d: string }>('select public.day_key_of($1::timestamptz)::text as d', [
      captured_at,
    ]);
    expect(r.rows[0]?.d).toBe(day_key);
  });

  it('REC-R8: 세션 시간대가 달라도 결과가 같다', async () => {
    await db.admin.exec(`set timezone = 'America/New_York'`);
    const r = await db.admin.query<{ d: string }>(`select public.day_key_of('2026-11-22T18:59:00Z')::text as d`);
    await db.admin.exec('reset timezone');
    expect(r.rows[0]?.d).toBe('2026-11-22');
  });
});

describe('current_day_key', () => {
  it('REC-R8: app_now() 기준으로 계산한다', async () => {
    await db.setNow('2026-11-22T18:59:00Z');
    const a = await db.admin.query<{ d: string }>('select public.current_day_key()::text as d');
    expect(a.rows[0]?.d).toBe('2026-11-22');
    await db.setNow('2026-11-22T19:00:00Z');
    const b = await db.admin.query<{ d: string }>('select public.current_day_key()::text as d');
    expect(b.rows[0]?.d).toBe('2026-11-23');
  });

  it('REC-R8: 로그인한 사용자도 호출할 수 있다', async () => {
    const uid = await db.createUser();
    const r = await db.as(uid, (q) => q.query<{ ok: boolean }>('select public.current_day_key() is not null as ok'));
    expect(r.rows[0]?.ok).toBe(true);
  });
});

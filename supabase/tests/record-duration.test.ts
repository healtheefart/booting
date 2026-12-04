import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge, makeGroup } from './helpers/fixtures';

// 3초 고정 녹화(REC-R2, 원칙 7): duration_ms는 DB가 2500~3500만 받는다.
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

describe('records.duration_ms', () => {
  it('REC-R2: duration_ms 2400·3600 INSERT 거부, 3000 허용', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const owner = await db.createUser({ nickname: '기록이', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid });
    const at = kst('2026-11-23 11:00');
    expect(await pgErrorCode(db.insertRecord(owner, cid, { capturedAt: at, durationMs: 2400 }))).toBe('23514');
    expect(await pgErrorCode(db.insertRecord(owner, cid, { capturedAt: at, durationMs: 3600 }))).toBe('23514');
    await db.insertRecord(owner, cid, { capturedAt: at, durationMs: 3000 });
  });

  it('REC-R2: 경계값 2500·3500은 허용하고 2499·3501은 거부', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const owner = await db.createUser({ nickname: '경계', onboarded: true });
    const gid = await makeGroup(db, owner);
    const cid = await makeChallenge(db, owner, { group_id: gid });
    const at = kst('2026-11-23 11:00');
    expect(await pgErrorCode(db.insertRecord(owner, cid, { capturedAt: at, durationMs: 2499 }))).toBe('23514');
    expect(await pgErrorCode(db.insertRecord(owner, cid, { capturedAt: at, durationMs: 3501 }))).toBe('23514');
    await db.insertRecord(owner, cid, { capturedAt: at, durationMs: 2500 });
    await db.insertRecord(owner, cid, { capturedAt: kst('2026-11-23 11:01'), durationMs: 3500 });
  });

  it('REC-R2: 옛 길이 제약(2000~5500)이 남지 않고 duration_ms check는 하나뿐', async () => {
    const r = await db.admin.query<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint
        where conrelid = 'public.records'::regclass and contype = 'c'
          and pg_get_constraintdef(oid) like '%duration_ms%'`,
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]?.def).toContain('2500');
    expect(r.rows[0]?.def).toContain('3500');
  });
});

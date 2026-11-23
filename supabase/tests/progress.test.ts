import { createTestDb, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt, type ChallengeInput } from './helpers/fixtures';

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

type Row = {
  user_id: string;
  days: number;
  streak: number;
  rate: string | null;
  spent: string | null;
  remaining: string | null;
  total: string | null;
};

async function setup(p: Partial<ChallengeInput> = {}) {
  await db.setNow(kst('2026-11-15 12:00'));
  const owner = await db.createUser({ onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid, ...p });
  return { owner, gid, cid };
}

const progress = async (uid: string, cid: string) =>
  (
    await db.as(uid, (q) =>
      q.query<Row>(
        `select user_id::text as user_id, days, streak, rate::text as rate, spent::text as spent,
                remaining::text as remaining, total::text as total
           from public.challenge_progress($1)`,
        [cid],
      ),
    )
  ).rows;

const num = (s: string | null | undefined) => (s == null ? null : Number(s));

describe('challenge_progress', () => {
  it('CHL-R7: 기록일 3일·goal 10이면 rate 0.3(같은 날 두 번은 하루)', async () => {
    const { owner, cid } = await setup({ goal_value: 10 });
    await recordAt(db, owner, cid, kst('2026-11-18 09:00'));
    await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
    await recordAt(db, owner, cid, kst('2026-11-21 10:00'));
    await recordAt(db, owner, cid, kst('2026-11-22 09:00'));
    await db.setNow(kst('2026-11-23 12:00'));
    const [row] = await progress(owner, cid);
    expect(row?.days).toBe(3);
    expect(num(row?.rate)).toBe(0.3);
  });

  it('CHL-R7: 어제까지 연속 2일이면 streak 2, 오늘 기록 없으면 어제까지 유지, 오늘 기록하면 3', async () => {
    const { owner, cid } = await setup();
    await recordAt(db, owner, cid, kst('2026-11-18 09:00'));
    await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
    await recordAt(db, owner, cid, kst('2026-11-22 23:00'));
    await db.setNow(kst('2026-11-23 12:00'));
    expect((await progress(owner, cid))[0]?.streak).toBe(2);
    await recordAt(db, owner, cid, kst('2026-11-23 12:00'));
    expect((await progress(owner, cid))[0]?.streak).toBe(3);
  });

  it('CHL-R7: 그제 이후 기록이 없으면 streak 0', async () => {
    const { owner, cid } = await setup();
    await recordAt(db, owner, cid, kst('2026-11-20 09:00'));
    await db.setNow(kst('2026-11-23 12:00'));
    expect((await progress(owner, cid))[0]?.streak).toBe(0);
  });

  it('CHL-R7: 오늘·어제 판정은 day_key 기준이다(03:30 기록은 전날)', async () => {
    const { owner, cid } = await setup();
    await recordAt(db, owner, cid, kst('2026-11-23 03:30')); // day 11/22
    await db.setNow(kst('2026-11-24 03:00')); // 아직 11/23
    expect((await progress(owner, cid))[0]?.streak).toBe(1);
    await db.setNow(kst('2026-11-24 04:00')); // 11/24, 어제(11/23) 기록 없음
    expect((await progress(owner, cid))[0]?.streak).toBe(0);
  });

  it('CHL-R8: 예산 초과 시 remaining 음수', async () => {
    const { owner, cid } = await setup({
      type: 'budget',
      goal_value: null,
      budget_amount: 10000,
      fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', required: true }],
      metric_field_key: 'amount',
    });
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { amount: 4500 });
    await recordAt(db, owner, cid, kst('2026-11-16 12:00'), { amount: 7500 });
    const [row] = await progress(owner, cid);
    expect(num(row?.spent)).toBe(12000);
    expect(num(row?.remaining)).toBe(-2000);
  });

  it('CHL-R8: 예산형은 참여자 본인 기록만 합한다', async () => {
    const { owner, gid, cid } = await setup({
      type: 'budget',
      goal_value: null,
      budget_amount: 10000,
      fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', required: true }],
      metric_field_key: 'amount',
    });
    const m = await addMember(db, gid, owner);
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { amount: 1000 });
    await recordAt(db, m, cid, kst('2026-11-15 12:30'), { amount: 3000 });
    const rows = await progress(owner, cid);
    const byUser = Object.fromEntries(rows.map((r) => [r.user_id, num(r.remaining)]));
    expect(byUser).toEqual({ [owner]: 9000, [m]: 7000 });
  });

  it('CHL-R8: 기록이 없으면 spent 0, remaining = 예산', async () => {
    const { owner, cid } = await setup({
      type: 'budget',
      goal_value: null,
      budget_amount: 10000,
      fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', required: true }],
      metric_field_key: 'amount',
    });
    const [row] = await progress(owner, cid);
    expect(row).toMatchObject({ days: 0, streak: 0 });
    expect(num(row?.spent)).toBe(0);
    expect(num(row?.remaining)).toBe(10000);
  });

  it('CHL-R9: 누적 합계와 비율(소수 오차 없음)', async () => {
    const { owner, cid } = await setup({
      type: 'accumulate',
      goal_value: 100,
      fields: [{ key: 'km', label: '거리', kind: 'number', unit: 'km', required: true }],
      metric_field_key: 'km',
    });
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { km: 0.1 });
    await recordAt(db, owner, cid, kst('2026-11-16 12:00'), { km: 0.2 });
    await recordAt(db, owner, cid, kst('2026-11-17 12:00'), { km: 30 });
    const [row] = await progress(owner, cid);
    expect(row?.total).toMatch(/^30\.30*$/);
    expect(num(row?.rate)).toBe(0.303);
  });

  it('CHL-R16: 참여 취소한 사람은 progress에서 빠지고 records는 남음', async () => {
    const { owner, gid, cid } = await setup();
    const m = await addMember(db, gid, owner);
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    await recordAt(db, m, cid, kst('2026-11-15 12:00'));
    await db.as(m, (q) => q.query('select public.leave_challenge($1)', [cid]));
    const rows = await progress(owner, cid);
    expect(rows.map((r) => r.user_id)).toEqual([owner]);
    const left = await db.admin.query('select 1 from public.records where challenge_id = $1 and user_id = $2', [
      cid,
      m,
    ]);
    expect(left.rows).toHaveLength(1);
  });

  it('CHL-R10: 다른 그룹 사용자는 진행률 0행', async () => {
    const { owner, cid } = await setup();
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'));
    const outsider = await db.createUser({ onboarded: true });
    await makeGroup(db, outsider, '남의 집');
    expect(await progress(outsider, cid)).toEqual([]);
  });

  it('CHL-R17: 종료된 챌린지도 진행률을 조회할 수 있고 streak는 종료일 기준', async () => {
    const { owner, cid } = await setup({ start_date: '2026-11-01', end_date: '2026-11-16' });
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'));
    await recordAt(db, owner, cid, kst('2026-11-16 12:00'));
    await db.setNow(kst('2026-11-25 12:00'));
    const [row] = await progress(owner, cid);
    expect(row).toMatchObject({ days: 2, streak: 2 });
  });
});

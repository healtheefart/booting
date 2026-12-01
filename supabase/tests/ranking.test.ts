import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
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
  rank: number;
  days: number;
  streak: number;
  rate: string | null;
  total: string | null;
  spent: string | null;
  remaining: string | null;
  remaining_ratio: string | null;
  over_budget: boolean | null;
};

const num = (s: string | null | undefined) => (s == null ? null : Number(s));
const ranking = async (uid: string | null, cid: string) =>
  (
    await db.as(uid, (q) =>
      q.query<Row>(
        `select user_id::text as user_id, rank, days, streak, rate::text as rate, total::text as total,
                spent::text as spent, remaining::text as remaining, remaining_ratio::text as remaining_ratio, over_budget
           from public.challenge_ranking($1)`,
        [cid],
      ),
    )
  ).rows;

const budget: Partial<ChallengeInput> = {
  type: 'budget',
  goal_value: null,
  budget_amount: 10000,
  fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', required: true }],
  metric_field_key: 'amount',
};
const accumulate: Partial<ChallengeInput> = {
  type: 'accumulate',
  goal_value: 100,
  fields: [{ key: 'km', label: '거리', kind: 'number', unit: 'km', required: true }],
  metric_field_key: 'km',
};

async function setup(p: Partial<ChallengeInput> = {}, members = 2) {
  await db.setNow(kst('2026-11-15 12:00'));
  const owner = await db.createUser({ nickname: '방장', onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid, ranking_enabled: true, ...p });
  const others: string[] = [];
  for (let i = 0; i < members; i++) {
    const m = await addMember(db, gid, owner, `멤버${i}`);
    await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
    others.push(m);
  }
  return { owner, gid, cid, others };
}

describe('challenge_ranking', () => {
  it('RANK-R1: 예산형 3건 후 spent·remaining', async () => {
    const { owner, cid } = await setup(budget, 0);
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { amount: 1000 });
    await recordAt(db, owner, cid, kst('2026-11-16 12:00'), { amount: 2000 });
    await recordAt(db, owner, cid, kst('2026-11-16 13:00'), { amount: 500 });
    const [row] = await ranking(owner, cid);
    expect(num(row?.spent)).toBe(3500);
    expect(num(row?.remaining)).toBe(6500);
    expect(num(row?.remaining_ratio)).toBe(0.65);
    expect(row?.over_budget).toBe(false);
  });

  it('RANK-R2: rate 같으면 streak 내림차순', async () => {
    const { owner, cid, others } = await setup({ goal_value: 10 }, 1);
    const [a] = others as [string];
    // 둘 다 2일(rate 0.2). owner는 어제·오늘 연속 2, a는 떨어진 이틀(오늘 기록으로 streak 1)
    await recordAt(db, owner, cid, kst('2026-11-16 09:00'));
    await recordAt(db, owner, cid, kst('2026-11-17 09:00'));
    await recordAt(db, a, cid, kst('2026-11-10 09:00'));
    await recordAt(db, a, cid, kst('2026-11-17 10:00'));
    await db.setNow(kst('2026-11-17 12:00'));
    const rows = await ranking(owner, cid);
    expect(rows.map((r) => r.user_id)).toEqual([owner, a]);
    expect(rows.map((r) => num(r.rate))).toEqual([0.2, 0.2]);
    expect(rows.map((r) => r.streak)).toEqual([2, 1]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2]);
  });

  it('RANK-R3: total 내림차순', async () => {
    const { owner, cid, others } = await setup(accumulate);
    const [a, b] = others as [string, string];
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { km: 5 });
    await recordAt(db, a, cid, kst('2026-11-15 12:30'), { km: 32.5 });
    await recordAt(db, b, cid, kst('2026-11-15 13:00'), { km: 10 });
    await recordAt(db, b, cid, kst('2026-11-16 13:00'), { km: 10 });
    const rows = await ranking(owner, cid);
    expect(rows.map((r) => r.user_id)).toEqual([a, b, owner]);
    expect(rows.map((r) => num(r.total))).toEqual([32.5, 20, 5]);
  });

  it('RANK-R4/R9: 예산 안은 남은 비율 내림차순, 초과는 아래·초과액 오름차순·over_budget true', async () => {
    const { owner, cid, others } = await setup(budget, 3);
    const [a, b, c] = others as [string, string, string];
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { amount: 3000 }); // 남은 70%
    await recordAt(db, a, cid, kst('2026-11-15 12:05'), { amount: 1000 }); // 90%
    await recordAt(db, b, cid, kst('2026-11-15 12:10'), { amount: 15000 }); // 초과 5000
    await recordAt(db, c, cid, kst('2026-11-15 12:15'), { amount: 13000 }); // 초과 3000
    const rows = await ranking(owner, cid);
    expect(rows.map((r) => r.user_id)).toEqual([a, owner, c, b]);
    expect(rows.map((r) => r.over_budget)).toEqual([false, false, true, true]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(num(rows[2]?.remaining)).toBe(-3000);
  });

  it('RANK-R5: 비멤버 0행, 참여 취소자 제외, ranking_enabled false면 0행', async () => {
    const { owner, cid, others, gid } = await setup({ goal_value: 10 }, 2);
    const stranger = await db.createUser({ onboarded: true });
    expect(await ranking(stranger, cid)).toHaveLength(0);
    expect(await ranking(owner, cid)).toHaveLength(3);
    await db.as(others[0]!, (q) => q.query('select public.leave_challenge($1)', [cid]));
    const rows = await ranking(owner, cid);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.user_id)).not.toContain(others[0]);
    const off = await makeChallenge(db, owner, { group_id: gid, ranking_enabled: false });
    expect(await ranking(owner, off)).toHaveLength(0);
  });

  it('RANK-R5: anon은 challenge_ranking을 실행할 수 없다', async () => {
    const { cid } = await setup({}, 0);
    expect(await pgErrorCode(ranking(null, cid))).toBe('42501');
  });

  it('RANK-R7: 어제까지 연속 유지, 하루 건너뛰면 끊김, 03:59 기록은 전날', async () => {
    const { owner, cid, others } = await setup({ goal_value: 10 }, 2);
    const [a, b] = others as [string, string];
    await recordAt(db, owner, cid, kst('2026-11-20 09:00'));
    await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
    await recordAt(db, a, cid, kst('2026-11-20 09:00'));
    await recordAt(db, a, cid, kst('2026-11-22 09:00')); // 21일 건너뜀
    await recordAt(db, b, cid, kst('2026-11-21 09:00'));
    await recordAt(db, b, cid, kst('2026-11-22 03:59')); // day_key 11/21: 위 기록과 같은 날이어야 한다
    await db.setNow(kst('2026-11-22 12:00'));
    const by = Object.fromEntries((await ranking(owner, cid)).map((r) => [r.user_id, r.streak]));
    expect(by[owner]).toBe(2); // 오늘(22) 기록 없음, 어제(21)부터 2일
    expect(by[a]).toBe(1);
    expect(by[b]).toBe(1);
    const bRow = (await ranking(owner, cid)).find((r) => r.user_id === b);
    expect(bRow?.days).toBe(1); // 03:59는 전날이라 11/21 하루로 센다(04:00이면 11/22라 2일)
  });

  it('RANK-R8: 인증형 rate·streak가 같으면 같은 순위', async () => {
    const { owner, cid, others } = await setup({ goal_value: 10 }, 1);
    await recordAt(db, owner, cid, kst('2026-11-16 09:00'));
    await recordAt(db, others[0]!, cid, kst('2026-11-16 10:00'));
    await db.setNow(kst('2026-11-17 12:00'));
    const rows = await ranking(owner, cid);
    expect(rows.map((r) => r.rank)).toEqual([1, 1]);
  });

  it('RANK-R1: 인증형 하루 여러 번 기록은 days 1일', async () => {
    const { owner, cid } = await setup({ goal_value: 10 }, 0);
    await recordAt(db, owner, cid, kst('2026-11-16 09:00'));
    await recordAt(db, owner, cid, kst('2026-11-16 12:00'));
    await recordAt(db, owner, cid, kst('2026-11-16 20:00'));
    const [row] = await ranking(owner, cid);
    expect(row?.days).toBe(1);
    expect(num(row?.rate)).toBe(0.1);
  });

  it('RANK-R8: 1, 2, 2, 4', async () => {
    const { owner, cid, others } = await setup(accumulate, 3);
    const [a, b, c] = others as [string, string, string];
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { km: 30 });
    await recordAt(db, a, cid, kst('2026-11-15 12:05'), { km: 20 });
    await recordAt(db, b, cid, kst('2026-11-15 12:10'), { km: 20 });
    await recordAt(db, c, cid, kst('2026-11-15 12:15'), { km: 1 });
    const rows = await ranking(owner, cid);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 2, 4]);
  });

  it('RANK-R11: update_challenge로 끄면 다음 조회 0행, 다시 켜면 돌아온다', async () => {
    const { owner, cid } = await setup({}, 1);
    expect(await ranking(owner, cid)).toHaveLength(2);
    await db.as(owner, (q) =>
      q.query('select public.update_challenge($1, $2::jsonb)', [cid, JSON.stringify({ ranking_enabled: false })]),
    );
    expect(await ranking(owner, cid)).toHaveLength(0);
    await db.as(owner, (q) =>
      q.query('select public.update_challenge($1, $2::jsonb)', [cid, JSON.stringify({ ranking_enabled: true })]),
    );
    expect(await ranking(owner, cid)).toHaveLength(2);
  });

  it('RANK-R6: delete_record 후 순위 반영', async () => {
    const { owner, cid, others } = await setup(accumulate, 1);
    const [a] = others as [string];
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { km: 5 });
    const big = await recordAt(db, a, cid, kst('2026-11-15 12:05'), { km: 50 });
    expect((await ranking(owner, cid))[0]?.user_id).toBe(a);
    await db.as(a, (q) => q.query('select public.delete_record($1)', [big]));
    const rows = await ranking(owner, cid);
    expect(rows[0]?.user_id).toBe(owner);
    expect(num(rows[1]?.total)).toBe(0);
  });

  it('RANK-R10: 차단한 사용자 행만 빠지고 다른 rank 값 그대로', async () => {
    const { owner, cid, others } = await setup(accumulate, 3);
    const [a, b, c] = others as [string, string, string];
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { km: 30 });
    await recordAt(db, a, cid, kst('2026-11-15 12:05'), { km: 20 });
    await recordAt(db, b, cid, kst('2026-11-15 12:10'), { km: 20 });
    await recordAt(db, c, cid, kst('2026-11-15 12:15'), { km: 1 });
    const before = await ranking(owner, cid);
    expect(before.map((r) => r.rank)).toEqual([1, 2, 2, 4]);
    await db.as(owner, (q) => q.query('select public.block_user($1)', [a]));
    const after = await ranking(owner, cid);
    expect(after.map((r) => r.user_id)).toEqual(before.filter((r) => r.user_id !== a).map((r) => r.user_id));
    // 번호는 다시 매기지 않는다: 1, 2(b), 4(c)
    expect(after.map((r) => r.rank)).toEqual([1, 2, 4]);
    expect(after).toEqual(before.filter((r) => r.user_id !== a));
  });

  it('SOC-R12: 차단당한 사람과 제3자의 challenge_ranking 결과는 차단 전과 같음', async () => {
    const { owner, cid, others } = await setup(accumulate, 2);
    const [a, b] = others as [string, string];
    await recordAt(db, owner, cid, kst('2026-11-15 12:00'), { km: 30 });
    await recordAt(db, a, cid, kst('2026-11-15 12:05'), { km: 20 });
    await recordAt(db, b, cid, kst('2026-11-15 12:10'), { km: 10 });
    const beforeBlocked = await ranking(a, cid);
    const beforeThird = await ranking(b, cid);
    await db.as(owner, (q) => q.query('select public.block_user($1)', [a]));
    expect(await ranking(a, cid)).toEqual(beforeBlocked);
    expect(await ranking(b, cid)).toEqual(beforeThird);
    expect(beforeBlocked).toHaveLength(3);
  });
});

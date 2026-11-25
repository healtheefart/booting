import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt } from './helpers/fixtures';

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

type Card = {
  challenge_id: string;
  group_id: string;
  group_name: string;
  type: string;
  title: string;
  custom_title: string | null;
  icon: string | null;
  start_date: string;
  end_date: string;
  record_limit: unknown;
  days: number;
  streak: number;
  rate: string | null;
  remaining: string | null;
  total: string | null;
  today_count: number;
  today_amount: string | null;
  today_records: { id: string; captured_at: string; day_key: string }[];
  unit: string | null;
};

const cards = async (uid: string) =>
  (
    await db.as(uid, (q) =>
      q.query<Card>(
        `select challenge_id::text as challenge_id, group_id::text as group_id, group_name, type, title, custom_title, icon,
                start_date::text as start_date, end_date::text as end_date, record_limit, days, streak,
                rate::text as rate, remaining::text as remaining, total::text as total,
                today_count, today_amount::text as today_amount, today_records, unit
           from public.my_challenge_cards()`,
      ),
    )
  ).rows;

const byId = (rows: Card[]) => Object.fromEntries(rows.map((r) => [r.challenge_id, r]));

const budget = {
  type: 'budget' as const,
  goal_value: null,
  budget_amount: 50000,
  fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', required: true }],
  metric_field_key: 'amount',
};

describe('my_challenge_cards', () => {
  it('CTAB-R2: 여러 그룹의 참여 챌린지를 모두 돌려주고 참여 안 한 것은 뺌', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const me = await db.createUser({ onboarded: true });
    const g1 = await makeGroup(db, me, '우리집');
    const friend = await db.createUser({ onboarded: true });
    const g2 = await makeGroup(db, friend, '친구들');
    const code = await db.as(
      friend,
      async (q) => (await q.query<{ c: string }>('select public.create_invite($1) as c', [g2])).rows[0]!.c,
    );
    await db.as(me, (q) => q.query('select public.accept_invite($1)', [code]));

    const mine1 = await makeChallenge(db, me, { group_id: g1, title: '내가 만든 것', icon: '💪' });
    const joined = await makeChallenge(db, friend, { group_id: g2, title: '친구 챌린지' });
    await db.as(me, (q) => q.query('select public.join_challenge($1)', [joined]));
    const notJoined = await makeChallenge(db, friend, { group_id: g2, title: '참여 안 함' });

    const rows = await cards(me);
    expect(rows.map((r) => r.challenge_id).sort()).toEqual([mine1, joined].sort());
    expect(rows.find((r) => r.challenge_id === notJoined)).toBeUndefined();
    expect(byId(rows)[joined]).toMatchObject({
      group_id: g2,
      group_name: '친구들',
      title: '친구 챌린지',
      type: 'proof',
    });
    expect(byId(rows)[mine1]).toMatchObject({ group_name: '우리집', icon: '💪', record_limit: { mode: 'none' } });
  });

  it('CTAB-R2: 시작 전 포함', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const me = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, me);
    const future = await makeChallenge(db, me, { group_id: g, start_date: '2026-11-25', end_date: '2026-12-01' });
    const rows = await cards(me);
    expect(byId(rows)[future]).toMatchObject({ start_date: '2026-11-25', today_count: 0, days: 0 });
  });

  it('CTAB-R2: 종료일 다음 day_key에는 목록에서 빠짐', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const me = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, me);
    const cid = await makeChallenge(db, me, { group_id: g, start_date: '2026-11-20', end_date: '2026-11-25' });
    await db.setNow(kst('2026-11-26 03:59')); // 아직 11/25
    expect((await cards(me)).map((r) => r.challenge_id)).toContain(cid);
    await db.setNow(kst('2026-11-26 04:00')); // 11/26
    expect((await cards(me)).map((r) => r.challenge_id)).not.toContain(cid);
  });

  it('CTAB-R3: custom_title은 본인 것만', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const me = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, me);
    const other = await addMember(db, g, me);
    const cid = await makeChallenge(db, me, { group_id: g, title: '기본' });
    await db.as(other, (q) => q.query('select public.join_challenge($1)', [cid]));
    await db.as(me, (q) => q.query(`select public.set_custom_title($1, '내 거')`, [cid]));
    await db.as(other, (q) => q.query(`select public.set_custom_title($1, '쟤 거')`, [cid]));
    expect(byId(await cards(me))[cid]).toMatchObject({ title: '기본', custom_title: '내 거' });
    expect(byId(await cards(other))[cid]).toMatchObject({ title: '기본', custom_title: '쟤 거' });
  });

  it('CTAB-R3: 예산형 today_amount 합계와 남은 예산(어제 기록은 오늘 금액에서 빠짐)', async () => {
    await db.setNow(kst('2026-11-22 12:00'));
    const me = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, me);
    const cid = await makeChallenge(db, me, { group_id: g, ...budget });
    await recordAt(db, me, cid, kst('2026-11-22 12:00'), { amount: 10000 });
    await recordAt(db, me, cid, kst('2026-11-23 08:00'), { amount: 4500 });
    await recordAt(db, me, cid, kst('2026-11-23 09:00'), { amount: 1500 });
    await db.setNow(kst('2026-11-23 12:00'));
    const card = byId(await cards(me))[cid]!;
    expect(Number(card.today_amount)).toBe(6000);
    expect(Number(card.remaining)).toBe(34000);
    expect(card.today_count).toBe(2);
  });

  it('CTAB-R3: 집계 항목의 단위를 돌려준다(누적형 단위, 인증형 null)', async () => {
    const me = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, me);
    const acc = await makeChallenge(db, me, {
      group_id: g,
      type: 'accumulate',
      goal_value: 100,
      fields: [{ key: 'dist', label: '거리', kind: 'number', unit: 'km', required: true }],
      metric_field_key: 'dist',
    });
    const proof = await makeChallenge(db, me, { group_id: g, goal_value: 10 });
    const rows = byId(await cards(me));
    expect(rows[acc]!.unit).toBe('km');
    expect(rows[proof]!.unit).toBeNull();
  });

  it('CTAB-R3: 인증형 today_count, 진행률, 오늘 기록 시각', async () => {
    await db.setNow(kst('2026-11-22 12:00'));
    const me = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, me);
    const cid = await makeChallenge(db, me, { group_id: g, goal_value: 10 });
    await recordAt(db, me, cid, kst('2026-11-22 12:00'));
    await recordAt(db, me, cid, kst('2026-11-23 08:00'));
    await recordAt(db, me, cid, kst('2026-11-23 09:00'));
    await db.setNow(kst('2026-11-23 12:00'));
    const card = byId(await cards(me))[cid]!;
    expect(card).toMatchObject({ today_count: 2, days: 2, streak: 2, today_amount: null });
    expect(Number(card.rate)).toBe(0.2);
    const today = card.today_records.filter((r) => r.day_key === '2026-11-23');
    expect(today.map((r) => Date.parse(r.captured_at))).toEqual([
      Date.parse(kst('2026-11-23 08:00')),
      Date.parse(kst('2026-11-23 09:00')),
    ]);
  });

  it('CTAB-R4: interval 제한이 새벽 4시를 넘으면 전날 마지막 기록도 today_records에 들어간다', async () => {
    await db.setNow(kst('2026-11-23 03:00'));
    const me = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, me);
    const cid = await makeChallenge(db, me, { group_id: g, record_limit: { mode: 'interval', value: 3 } });
    await recordAt(db, me, cid, kst('2026-11-23 03:00')); // day 11/22
    await db.setNow(kst('2026-11-23 04:30')); // day 11/23
    const card = byId(await cards(me))[cid]!;
    expect(card.today_count).toBe(0);
    expect(card.today_records).toEqual([
      { id: expect.any(String), captured_at: expect.any(String), day_key: '2026-11-22' },
    ]);
  });

  it('GRP-R3: 나간 그룹의 챌린지는 빠짐', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const owner = await db.createUser({ onboarded: true });
    const g = await makeGroup(db, owner);
    const me = await addMember(db, g, owner);
    const cid = await makeChallenge(db, owner, { group_id: g });
    await db.as(me, (q) => q.query('select public.join_challenge($1)', [cid]));
    expect((await cards(me)).map((r) => r.challenge_id)).toContain(cid);
    await db.as(me, (q) => q.query('select public.leave_group($1)', [g]));
    expect((await cards(me)).map((r) => r.challenge_id)).not.toContain(cid);
  });

  it('CTAB-R2: 다른 그룹 사용자의 카드는 섞이지 않는다(내 것만)', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const a = await db.createUser({ onboarded: true });
    const ga = await makeGroup(db, a);
    await makeChallenge(db, a, { group_id: ga });
    const b = await db.createUser({ onboarded: true });
    expect(await cards(b)).toEqual([]);
  });

  it('CTAB-R2: 로그인하지 않으면 호출 불가', async () => {
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.my_challenge_cards()')))).toBe('42501');
  });
});

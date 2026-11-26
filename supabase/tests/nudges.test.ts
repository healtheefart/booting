/**
 * 찌르기(08-social, M2 Task 4). SOC-R3, R4, R10, R11, CHAT-R10
 * 시각은 2026-11-23 12:00 KST로 고정한다(기본 챌린지 기간 11/01~12/31 안).
 */
import { createTestDb, expectPgError, type TestDb } from './helpers/db';
import { kst, makeChallenge, recordAt, type ChallengeInput } from './helpers/fixtures';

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

const NOW = kst('2026-11-23 12:00');
const plusMinutes = (iso: string, min: number) => new Date(Date.parse(iso) + min * 60_000).toISOString();

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

const join = (uid: string, cid: string) => db.as(uid, (q) => q.query('select public.join_challenge($1)', [cid]));

const nudge = (from: string | null, cid: string, to: string) =>
  db.as(from, (q) => q.query('select public.send_nudge($1, $2)', [cid, to]));

type Target = { user_id: string; recorded_today: boolean; cooldown_until: string | null };
const targets = async (uid: string, cid: string): Promise<Target[]> =>
  (
    await db.as(uid, (q) =>
      q.query<Target>(
        `select user_id::text as user_id, recorded_today, cooldown_until::text as cooldown_until
         from public.nudge_targets($1) order by user_id`,
        [cid],
      ),
    )
  ).rows;

/** p가 실패하면 {message, detail}을 돌려준다 */
async function pgError(p: Promise<unknown>): Promise<{ message?: string; detail?: string } | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    const err = e as { message?: string; detail?: string };
    return { message: err.message, detail: err.detail };
  }
}

const nudgeCount = async (from: string, to: string) =>
  (
    await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.nudges where from_user_id = $1 and to_user_id = $2',
      [from, to],
    )
  ).rows[0]!.n;

/** a(보낸이, 방장)가 만든 챌린지에 b가 참여한 그룹. others는 같은 그룹 멤버(챌린지 참여는 하지 않음) */
async function setup(p: Partial<ChallengeInput> = {}, others = 0) {
  await db.setNow(NOW);
  const a = await onboarded('보낸이');
  const b = await onboarded('받는이');
  const extra: string[] = [];
  for (let i = 0; i < others; i += 1) extra.push(await onboarded());
  const gid = await db.seedGroup(a, [b, ...extra], '우리집');
  const cid = await makeChallenge(db, a, { group_id: gid, title: '헬스 30일', ...p });
  await join(b, cid);
  return { a, b, extra, gid, cid };
}

const budget: Partial<ChallengeInput> = {
  type: 'budget',
  goal_value: null,
  budget_amount: 50000,
  fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', required: true }],
  metric_field_key: 'amount',
};

describe('send_nudge', () => {
  it('SOC-R3: 성공 시 nudges 1행과 받는 사람 outbox nudge 1행', async () => {
    const { a, b, gid, cid } = await setup();
    await nudge(a, cid, b);

    expect(await nudgeCount(a, b)).toBe(1);
    const rows = await db.outbox({ groupId: gid });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: b,
      kind: 'nudge',
      message_id: null,
      title: '우리집',
      body: "보낸이님이 '헬스 30일' 기록을 기다려요",
      data: { kind: 'nudge', challengeId: cid, groupId: gid },
      sent_at: null,
    });
  });

  it('SOC-R11: 본문은 받는 사람 custom_title, 없으면 기본 제목', async () => {
    const { a, b, extra, gid, cid } = await setup({}, 1);
    const c = extra[0]!;
    await join(c, cid);
    await db.as(b, (q) => q.query('select public.set_custom_title($1, $2)', [cid, '내 운동']));

    await nudge(a, cid, b);
    await nudge(a, cid, c);

    const byUser = Object.fromEntries((await db.outbox({ groupId: gid })).map((r) => [r.user_id, r.body]));
    expect(byUser[b]).toBe("보낸이님이 '내 운동' 기록을 기다려요");
    expect(byUser[c]).toBe("보낸이님이 '헬스 30일' 기록을 기다려요");
  });

  it("SOC-R3: 59분 뒤 nudge_cooldown(detail '60'), 60분 정각 허용", async () => {
    const { a, b, cid } = await setup();
    await nudge(a, cid, b);

    await db.setNow(plusMinutes(NOW, 59));
    expect(await pgError(nudge(a, cid, b))).toEqual({ message: 'nudge_cooldown', detail: '60' });
    expect(await nudgeCount(a, b)).toBe(1);

    await db.setNow(plusMinutes(NOW, 60));
    await nudge(a, cid, b);
    expect(await nudgeCount(a, b)).toBe(2);
  });

  it('SOC-R3: 다른 챌린지라도 같은 대상이면 1시간 제한', async () => {
    const { a, b, gid, cid } = await setup();
    const cid2 = await makeChallenge(db, a, { group_id: gid, title: '물 마시기' });
    await join(b, cid2);

    await nudge(a, cid, b);
    await db.setNow(plusMinutes(NOW, 30));
    expect(await pgError(nudge(a, cid2, b))).toEqual({ message: 'nudge_cooldown', detail: '1800' });
    // 반대 방향은 따로 센다
    await nudge(b, cid2, a);
    expect(await nudgeCount(b, a)).toBe(1);
  });

  it('SOC-R10: 오늘 기록한 사람 already_recorded, 자기 자신 nudge_self, 예산형 nudge_budget', async () => {
    const { a, b, gid, cid } = await setup();
    await recordAt(db, b, cid, kst('2026-11-23 09:00'));
    await db.setNow(NOW);
    await expectPgError(nudge(a, cid, b), 'already_recorded');
    await expectPgError(nudge(a, cid, a), 'nudge_self');

    const bid = await makeChallenge(db, a, { group_id: gid, title: '용돈', ...budget });
    await join(b, bid);
    await expectPgError(nudge(a, bid, b), 'nudge_budget');

    expect(await nudgeCount(a, b)).toBe(0);
    expect(await nudgeCount(a, a)).toBe(0);
    expect(await db.outbox({ groupId: gid }).then((rows) => rows.filter((r) => r.kind === 'nudge'))).toEqual([]);
  });

  it('SOC-R10: 03:59 KST 기록은 어제 것이라 04:00 이후 찌르기 허용', async () => {
    const { a, b, cid } = await setup();
    // 11/23 03:58에 찍어 03:59에 올림(day_key 11/22)
    await db.setNow('2026-11-22T18:59:00.000Z');
    await db.insertRecord(b, cid, { capturedAt: '2026-11-22T18:58:00.000Z' });

    await db.setNow('2026-11-22T18:59:30.000Z'); // 03:59:30 KST, 아직 11/22
    await expectPgError(nudge(a, cid, b), 'already_recorded');

    await db.setNow(kst('2026-11-23 04:00')); // 11/23 시작
    await nudge(a, cid, b);
    expect(await nudgeCount(a, b)).toBe(1);
  });

  it('SOC-R10: 비참여자·나간 멤버에게 not_participant', async () => {
    const { a, b, extra, gid, cid } = await setup({}, 2);
    const [notJoined, leaver] = extra as [string, string];
    await join(leaver, cid);
    await db.as(leaver, (q) => q.query('select public.leave_group($1)', [gid]));

    await expectPgError(nudge(a, cid, notJoined), 'not_participant');
    await expectPgError(nudge(a, cid, leaver), 'not_participant');
    // 보내는 사람도 현재 멤버이자 참여자여야 한다
    await expectPgError(nudge(notJoined, cid, b), 'not_participant');
    await db.setNow(plusMinutes(NOW, 1));
    await expectPgError(nudge(leaver, cid, b), 'not_participant');

    expect(await nudgeCount(a, notJoined)).toBe(0);
    expect(await nudgeCount(a, leaver)).toBe(0);
  });

  it('SOC-R10: 시작 전·종료 후 challenge_not_active', async () => {
    const { a, b, gid } = await setup();
    const future = await makeChallenge(db, a, {
      group_id: gid,
      title: '다음 주',
      start_date: '2026-11-25',
      end_date: '2026-12-31',
    });
    await join(b, future);
    await expectPgError(nudge(a, future, b), 'challenge_not_active');

    const ending = await makeChallenge(db, a, {
      group_id: gid,
      title: '이번 주',
      start_date: '2026-11-20',
      end_date: '2026-11-30',
    });
    await join(b, ending);
    await db.setNow(kst('2026-12-01 12:00'));
    await expectPgError(nudge(a, ending, b), 'challenge_not_active');
    expect(await nudgeCount(a, b)).toBe(0);
  });

  it('SOC-R4: 다른 그룹 사용자 send_nudge는 not_participant, nudges select 0행', async () => {
    const { a, b, extra, cid } = await setup({}, 1);
    const sameGroup = extra[0]!;
    const outsider = await onboarded();
    await db.seedGroup(outsider, [], '남의 집');

    await expectPgError(nudge(outsider, cid, b), 'not_participant');
    await nudge(a, cid, b);

    const seen = async (uid: string) =>
      (await db.as(uid, (q) => q.query('select id from public.nudges where to_user_id = $1', [b]))).rows.length;
    expect(await seen(outsider)).toBe(0);
    expect(await seen(sameGroup)).toBe(0); // 보낸·받은 사람만
    expect(await seen(a)).toBe(1);
    expect(await seen(b)).toBe(1);

    // 직접 쓰기는 정책이 없다
    const ins = await db
      .as(a, (q) =>
        q.query('insert into public.nudges (from_user_id, to_user_id, challenge_id) values ($1, $2, $3)', [a, b, cid]),
      )
      .then(
        () => 'ok',
        (e: { code?: string }) => e.code,
      );
    expect(ins).toBe('42501');
  });

  it('CHAT-R10: chat_muted 멤버도 찌르기 outbox 생성', async () => {
    const { a, b, gid, cid } = await setup();
    await db.as(b, (q) => q.query('select public.set_chat_muted($1, true)', [gid]));
    await nudge(a, cid, b);
    expect((await db.outbox({ userId: b, groupId: gid })).map((r) => r.kind)).toEqual(['nudge']);
  });
});

describe('nudge_targets', () => {
  it('SOC-R10: nudge_targets가 recorded_today와 cooldown_until을 맞게 돌려줌', async () => {
    const { a, b, extra, gid, cid } = await setup({}, 2);
    const [c, leaver] = extra as [string, string];
    await join(c, cid);
    await join(leaver, cid);
    await db.as(leaver, (q) => q.query('select public.leave_group($1)', [gid]));

    await recordAt(db, b, cid, kst('2026-11-23 09:00'));
    await db.setNow(NOW);
    await nudge(a, cid, c);

    const expectedCooldown = (
      await db.admin.query<{ t: string }>(`select ($1::timestamptz + interval '1 hour')::text as t`, [NOW])
    ).rows[0]!.t;
    const want = [
      { user_id: b, recorded_today: true, cooldown_until: null },
      { user_id: c, recorded_today: false, cooldown_until: expectedCooldown },
    ].sort((x, y) => x.user_id.localeCompare(y.user_id));
    const got = await targets(a, cid);
    expect([...got].sort((x, y) => x.user_id.localeCompare(y.user_id))).toEqual(want);

    // 1시간이 지나면 cooldown_until은 null, 4시가 지나면 recorded_today는 false
    await db.setNow(kst('2026-11-24 04:00'));
    const later = await targets(a, cid);
    expect(later.every((t) => t.cooldown_until === null && !t.recorded_today)).toBe(true);
    expect(later.map((t) => t.user_id).sort()).toEqual([b, c].sort());

    // custom_title 같은 열은 돌려주지 않는다
    const cols = await db.as(a, (q) => q.query('select * from public.nudge_targets($1) limit 1', [cid]));
    expect(cols.fields.map((f) => f.name).sort()).toEqual(['cooldown_until', 'recorded_today', 'user_id']);
  });

  it('SOC-R4: 다른 그룹 사용자·나간 멤버의 nudge_targets는 0행', async () => {
    const { a, b, extra, gid, cid } = await setup({}, 1);
    const leaver = extra[0]!;
    await join(leaver, cid);
    expect((await targets(leaver, cid)).map((t) => t.user_id).sort()).toEqual([a, b].sort());

    await db.as(leaver, (q) => q.query('select public.leave_group($1)', [gid]));
    expect(await targets(leaver, cid)).toEqual([]);

    const outsider = await onboarded();
    await db.seedGroup(outsider, [], '남의 집');
    expect(await targets(outsider, cid)).toEqual([]);
  });
});

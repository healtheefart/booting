/**
 * 챌린지 알림(04-challenges CHL-R19~R21, R23, M8 Task 5)
 * challenge_alarms, challenge_alarm_runs, set_challenge_alarms, dismiss_challenge_alarm, challenge_alarm_tick
 * 2026-12-07은 월요일(ISO 1)이다. 챌린지 기본 기간은 2026-11-01 ~ 2027-12-31(helpers/fixtures).
 */
import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, recordAt, type ChallengeInput } from './helpers/fixtures';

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

type Alarm = { weekdays: number[]; time: string };
type Run = {
  id: string;
  user_id: string;
  day_key: string;
  sent_count: number;
  next_at: string | null;
  stopped: string | null;
};

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

const setAlarms = (
  uid: string | null,
  cid: string,
  alarms: Alarm[],
  interval: number | null = null,
  count: number | null = null,
) =>
  db.as(uid, (q) =>
    q.query('select public.set_challenge_alarms($1::uuid, $2::jsonb, $3::int, $4::int)', [
      cid,
      JSON.stringify(alarms),
      interval,
      count,
    ]),
  );

const tick = async (wall: string) => {
  await db.setNow(kst(wall));
  return db.asService((q) => q.query<{ r: Record<string, number> }>('select public.challenge_alarm_tick() as r'));
};

const join = (uid: string, cid: string) => db.as(uid, (q) => q.query('select public.join_challenge($1)', [cid]));

const alarmPushes = async (uid: string, cid?: string) =>
  (await db.outbox({ userId: uid })).filter(
    (r) => r.kind === 'challenge_alarm' && (cid === undefined || r.data.challengeId === cid),
  );

const runsOf = async (uid: string, cid: string): Promise<Run[]> =>
  (
    await db.admin.query<Run>(
      `select r.id::text as id, r.user_id::text as user_id, r.day_key::text as day_key, r.sent_count, r.next_at::text as next_at, r.stopped
         from public.challenge_alarm_runs r join public.challenge_alarms a on a.id = r.alarm_id
        where r.user_id = $1 and a.challenge_id = $2
        order by r.day_key`,
      [uid, cid],
    )
  ).rows;

const alarmsOf = async (cid: string) =>
  (
    await db.admin.query<{ weekdays: number[]; at_time: string }>(
      'select weekdays, at_time::text as at_time from public.challenge_alarms where challenge_id = $1 order by at_time',
      [cid],
    )
  ).rows;

/** owner가 그룹과 챌린지를 만들고 members가 그 챌린지에 참여한다 */
async function setup(opts: { members?: number; challenge?: Partial<ChallengeInput> } = {}) {
  await db.setNow(kst('2026-11-01 09:00'));
  const owner = await onboarded('방장');
  const gid = await db.seedGroup(owner, []);
  const members: string[] = [];
  for (let i = 0; i < (opts.members ?? 1); i += 1) members.push(await addMember(db, gid, owner));
  const cid = await makeChallenge(db, owner, { group_id: gid, ...opts.challenge });
  for (const m of members) await join(m, cid);
  return { owner, gid, cid, members };
}

const MON_8: Alarm[] = [{ weekdays: [1], time: '08:00' }];

describe('알림 설정(CHL-R19)', () => {
  it('CHL-R19: 알림 4개째는 거부', async () => {
    const { owner, cid } = await setup();
    const three: Alarm[] = [
      { weekdays: [1], time: '08:00' },
      { weekdays: [1], time: '12:00' },
      { weekdays: [1], time: '20:00' },
    ];
    await setAlarms(owner, cid, three);
    expect(await alarmsOf(cid)).toHaveLength(3);

    await expectPgError(setAlarms(owner, cid, [...three, { weekdays: [2], time: '09:00' }]), 'alarm_limit_reached');
    // 실패하면 이전 설정이 그대로
    expect((await alarmsOf(cid)).map((a) => a.at_time)).toEqual(['08:00:00', '12:00:00', '20:00:00']);

    // 표에 직접 넣는 길(트리거)도 막는다
    await expectPgError(
      db.admin.query(
        `insert into public.challenge_alarms (challenge_id, weekdays, at_time) values ($1, '{3}', '07:00')`,
        [cid],
      ),
      'alarm_limit_reached',
    );
  });

  it('CHL-R19: 같은 요일·시각 겹침 거부', async () => {
    const { owner, cid } = await setup();
    await expectPgError(
      setAlarms(owner, cid, [
        { weekdays: [1, 2], time: '08:00' },
        { weekdays: [2, 3], time: '08:00' },
      ]),
      'alarm_overlap',
    );
    expect(await alarmsOf(cid)).toHaveLength(0);

    // 요일이 겹치지 않거나 시각이 다르면 된다
    await setAlarms(owner, cid, [
      { weekdays: [1, 2], time: '08:00' },
      { weekdays: [3], time: '08:00' },
      { weekdays: [1], time: '08:01' },
    ]);
    expect(await alarmsOf(cid)).toHaveLength(3);

    // 요일 0개·범위 밖·중복, 초가 있는 시각은 DB가 거부
    for (const bad of [
      { weekdays: [], time: '08:00' },
      { weekdays: [0], time: '08:00' },
      { weekdays: [8], time: '08:00' },
      { weekdays: [1, 1], time: '08:00' },
      { weekdays: [1], time: '08:00:30' },
    ]) {
      expect(await pgErrorCode(setAlarms(owner, cid, [bad]))).toBe('23514');
    }
    expect(await alarmsOf(cid)).toHaveLength(3);
  });

  it('CHL-R19: 24:00 시각은 거부', async () => {
    const { owner, cid } = await setup();
    expect(await pgErrorCode(setAlarms(owner, cid, [{ weekdays: [1], time: '24:00' }]))).toBe('23514');
    expect(
      await pgErrorCode(
        db.admin.query(
          `insert into public.challenge_alarms (challenge_id, weekdays, at_time) values ($1, '{1}', '24:00')`,
          [cid],
        ),
      ),
    ).toBe('23514');
    expect(await alarmsOf(cid)).toHaveLength(0);
    await setAlarms(owner, cid, [{ weekdays: [1], time: '23:59' }]);
    expect(await alarmsOf(cid)).toEqual([{ weekdays: [1], at_time: '23:59:00' }]);
  });

  it('CHL-R19: 간격 15분·횟수 4·한쪽만 null 거부', async () => {
    const { owner, cid } = await setup();
    for (const [interval, count] of [
      [15, 1],
      [10, 4],
      [10, 0],
      [10, null],
      [null, 2],
    ] as const) {
      expect(await pgErrorCode(setAlarms(owner, cid, MON_8, interval, count))).toBe('23514');
    }
    for (const interval of [10, 20, 30, 60]) {
      for (const count of [1, 2, 3]) await setAlarms(owner, cid, MON_8, interval, count);
    }
    await setAlarms(owner, cid, MON_8, null, null);
    const c = await db.admin.query(
      'select alarm_repeat_interval_min as i, alarm_repeat_count as n from public.challenges where id = $1',
      [cid],
    );
    expect(c.rows).toEqual([{ i: null, n: null }]);
  });
});

describe('알림 바꾸기(CHL-R23)', () => {
  it('CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부', async () => {
    const { owner, gid, members } = await setup({ members: 2 });
    const [creator, other] = members as [string, string];
    const cid = await makeChallenge(db, creator, { group_id: gid });
    await join(other, cid);

    await expectPgError(setAlarms(other, cid, MON_8), 'not_allowed');
    expect(await alarmsOf(cid)).toHaveLength(0);
    // 다른 그룹 사용자도 거부
    const outsider = await onboarded();
    await db.seedGroup(outsider, []);
    await expectPgError(setAlarms(outsider, cid, MON_8), 'not_allowed');
    // anon은 실행 권한이 없다
    expect(await pgErrorCode(setAlarms(null, cid, MON_8))).toBe('42501');

    // 만든 사람과 그룹 owner는 된다
    await setAlarms(creator, cid, MON_8);
    await setAlarms(owner, cid, [{ weekdays: [2], time: '09:00' }]);
    expect(await alarmsOf(cid)).toEqual([{ weekdays: [2], at_time: '09:00:00' }]);
  });

  it('CHL-R23: 그룹을 나간 만든 사람은 set_challenge_alarms 거부', async () => {
    const { gid, members } = await setup({ members: 1 });
    const creator = members[0]!;
    const cid = await makeChallenge(db, creator, { group_id: gid });
    await setAlarms(creator, cid, MON_8);
    await db.as(creator, (q) => q.query('select public.leave_group($1)', [gid]));

    await expectPgError(setAlarms(creator, cid, [{ weekdays: [3], time: '10:00' }]), 'not_allowed');
    expect(await alarmsOf(cid)).toEqual([{ weekdays: [1], at_time: '08:00:00' }]);
  });

  it('CHL-R23: 바꾸면 안내 메시지 1건, 진행 중 run은 changed', async () => {
    const { owner, gid, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    const notices = async () =>
      (
        await db.admin.query<{ id: string; body: string }>(
          `select id::text as id, body from public.messages where group_id = $1 and system_kind = 'alarm_changed' order by created_at`,
          [gid],
        )
      ).rows;

    // 참여자가 있으므로 처음 정할 때도 안내 메시지가 있다(결정 B)
    await setAlarms(owner, cid, MON_8, 10, 2);
    expect(await notices()).toHaveLength(1);

    await tick('2026-12-07 08:00');
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: null, sent_count: 1 });

    // 알림 시각은 그대로 두고 다시 알림만 끈다
    await db.setNow(kst('2026-12-07 08:03'));
    await setAlarms(owner, cid, MON_8, null, null);
    const n = (await notices()).slice(1);
    expect(n).toHaveLength(1);
    expect(n[0]!.body).toBe("'헬스 30일' 알림이 바뀌었어요");
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: 'changed', next_at: null });
    expect((await runsOf(owner, cid))[0]).toMatchObject({ stopped: 'changed', next_at: null });

    // 멈춘 회차는 다시 알림을 보내지 않는다
    await tick('2026-12-07 08:10');
    expect(await alarmPushes(m, cid)).toHaveLength(1);

    // 안내 메시지는 푸시가 없다(CHAT-R15)
    const pushed = await db.admin.query('select 1 from public.push_outbox where message_id = $1', [n[0]!.id]);
    expect(pushed.rows).toHaveLength(0);

    // 모두 끄는 것도 바꾸기다
    await setAlarms(owner, cid, [], null, null);
    expect(await notices()).toHaveLength(3);
    expect(await alarmsOf(cid)).toHaveLength(0);
  });

  it('CHL-R23: 안내 메시지는 기본 제목을 쓴다(바꾼 사람의 내 제목이 아님)', async () => {
    const { owner, gid, cid } = await setup();
    await db.as(owner, (q) => q.query('select public.set_custom_title($1, $2)', [cid, '나만의 운동']));
    await setAlarms(owner, cid, MON_8);
    await setAlarms(owner, cid, [{ weekdays: [1, 3], time: '07:30' }]);
    const r = await db.admin.query<{ body: string }>(
      `select body from public.messages where group_id = $1 and system_kind = 'alarm_changed'`,
      [gid],
    );
    expect(r.rows).toEqual([{ body: "'헬스 30일' 알림이 바뀌었어요" }, { body: "'헬스 30일' 알림이 바뀌었어요" }]);
  });

  const alarmNotices = async (gid: string) =>
    (
      await db.admin.query<{ body: string }>(
        `select body from public.messages where group_id = $1 and system_kind = 'alarm_changed'`,
        [gid],
      )
    ).rows;

  it('CHL-R23: 참여자 있는 챌린지에 처음 알림을 넣으면 안내 메시지 1건', async () => {
    const { owner, gid, cid } = await setup({ members: 1 });
    await setAlarms(owner, cid, MON_8);
    expect(await alarmNotices(gid)).toEqual([{ body: "'헬스 30일' 알림이 바뀌었어요" }]);
  });

  it('CHL-R23: 만든 사람만 참여한 챌린지는 안내 메시지 없음', async () => {
    const { owner, gid, cid, members } = await setup({ members: 1 });
    // 멤버가 그룹에 있어도 참여하지 않은 챌린지면 안내 없음
    const solo = await makeChallenge(db, owner, { group_id: gid });
    await setAlarms(owner, solo, MON_8);
    await setAlarms(owner, solo, [{ weekdays: [2], time: '09:00' }], 10, 1);
    await setAlarms(owner, solo, [], null, null);
    expect(await alarmNotices(gid)).toHaveLength(0);

    // 참여자가 그룹을 나가면 다시 만든 사람만 남은 것으로 본다
    await db.as(members[0]!, (q) => q.query('select public.leave_group($1)', [gid]));
    await setAlarms(owner, cid, MON_8);
    expect(await alarmNotices(gid)).toHaveLength(0);
  });

  it('CHL-R23: 같은 설정을 다시 저장하면 안내 메시지와 회차 멈춤이 없다', async () => {
    const { owner, gid, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(
      owner,
      cid,
      [
        { weekdays: [1, 3], time: '08:00' },
        { weekdays: [2], time: '21:30' },
      ],
      10,
      2,
    );
    expect(await alarmNotices(gid)).toHaveLength(1);
    await tick('2026-12-07 08:00');
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: null, sent_count: 1 });

    // 목록 순서·요일 순서만 다르게 다시 저장
    await db.setNow(kst('2026-12-07 08:03'));
    await setAlarms(
      owner,
      cid,
      [
        { weekdays: [2], time: '21:30' },
        { weekdays: [3, 1], time: '08:00' },
      ],
      10,
      2,
    );
    expect(await alarmNotices(gid)).toHaveLength(1);
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: null, sent_count: 1 });
    await tick('2026-12-07 08:10');
    expect(await alarmPushes(m, cid)).toHaveLength(2);

    // 다시 알림 횟수만 달라도 바꾼 것이다
    await setAlarms(
      owner,
      cid,
      [
        { weekdays: [1, 3], time: '08:00' },
        { weekdays: [2], time: '21:30' },
      ],
      10,
      3,
    );
    expect(await alarmNotices(gid)).toHaveLength(2);
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: 'changed' });
  });
});

describe('알림 보내기(CHL-R20)', () => {
  it('CHL-R20: 월 08:00 알림은 월 08:00 KST tick에서 참여자마다 push 1건, 제목은 custom_title 우선', async () => {
    const { owner, gid, cid, members } = await setup({ members: 2 });
    const [a, b] = members as [string, string];
    await db.as(a, (q) => q.query('select public.set_custom_title($1, $2)', [cid, '아침 운동']));
    await setAlarms(owner, cid, MON_8);

    // 시각이 다르거나 요일이 다르면 보내지 않는다
    await tick('2026-12-07 07:59');
    await tick('2026-12-08 08:00');
    expect(await alarmPushes(a, cid)).toHaveLength(0);

    await tick('2026-12-07 08:00');
    const pa = await alarmPushes(a, cid);
    expect(pa).toHaveLength(1);
    expect(pa[0]!.body).toBe("'아침 운동' 기록할 시간이에요");
    expect(pa[0]!.group_id).toBe(gid);
    const runA = (await runsOf(a, cid))[0]!;
    expect(runA).toMatchObject({ day_key: '2026-12-07', sent_count: 1, stopped: 'done' });
    expect(pa[0]!.data).toEqual({ kind: 'challenge_alarm', runId: runA.id, challengeId: cid, groupId: gid });
    const meta = await db.admin.query('select category_id, thread_id from public.push_outbox where id = $1', [
      pa[0]!.id,
    ]);
    expect(meta.rows).toEqual([{ category_id: 'challenge_alarm', thread_id: `group:${gid}` }]);

    expect(await alarmPushes(b, cid)).toHaveLength(1);
    expect(await alarmPushes(owner, cid)).toHaveLength(1);
  });

  it('CHL-R20: 내 제목이 없는 참여자는 기본 제목을 받는다', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    await db.as(owner, (q) => q.query('select public.set_custom_title($1, $2)', [cid, '방장 제목']));
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:01' }]);
    await tick('2026-12-07 08:01');
    expect((await alarmPushes(members[0]!, cid)).map((p) => p.body)).toEqual(["'헬스 30일' 기록할 시간이에요"]);
    expect((await alarmPushes(owner, cid)).map((p) => p.body)).toEqual(["'방장 제목' 기록할 시간이에요"]);
  });

  it('CHL-R20: tick을 같은 시각에 두 번 불러도 푸시는 1건', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:02' }], 10, 1);
    await tick('2026-12-07 08:02');
    await tick('2026-12-07 08:02');
    expect(await alarmPushes(members[0]!, cid)).toHaveLength(1);
    expect(await runsOf(members[0]!, cid)).toHaveLength(1);
    // 같은 회차 유일 제약(알림·사람·day_key)
    const dup = db.admin.query(
      `insert into public.challenge_alarm_runs (alarm_id, user_id, day_key, sent_count)
       select alarm_id, user_id, day_key, 1 from public.challenge_alarm_runs where user_id = $1`,
      [members[0]!],
    );
    expect(await pgErrorCode(dup)).toBe('23505');
  });

  it('CHL-R20: 월 02:00 알림은 전날 day_key 기록이 있으면 보내지 않는다', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1], time: '02:00' }]);
    // 일요일 21:00 기록(day_key 2026-12-06)
    await recordAt(db, m, cid, kst('2026-12-06 21:00'));

    await tick('2026-12-07 02:00');
    expect(await alarmPushes(m, cid)).toHaveLength(0);
    expect(await alarmPushes(owner, cid)).toHaveLength(1);
    expect((await runsOf(owner, cid))[0]!.day_key).toBe('2026-12-06');
  });

  it('CHL-R20: 오늘 기록한 사람·기록 제한 다 채운 사람·notify_challenge 끈 사람·시작 전/끝난 챌린지는 보내지 않는다', async () => {
    const { owner, gid, cid, members } = await setup({ members: 4 });
    const [recorded, off, ok, limited] = members as [string, string, string, string];
    // 12시간 간격 제한 챌린지
    const limitedCid = await makeChallenge(db, owner, { group_id: gid, record_limit: { mode: 'interval', value: 12 } });
    await join(limited, limitedCid);
    const notYet = await makeChallenge(db, owner, { group_id: gid, start_date: '2026-12-08' });
    const ended = await makeChallenge(db, owner, { group_id: gid, end_date: '2026-12-06' });
    for (const c of [cid, limitedCid, notYet, ended]) await setAlarms(owner, c, [{ weekdays: [1], time: '08:03' }]);

    await recordAt(db, recorded, cid, kst('2026-12-07 07:00'));
    // 어제(day_key 12-06) 22:00 기록: 오늘 기록은 없지만 12시간 안이라 지금 기록할 수 없다
    await recordAt(db, limited, limitedCid, kst('2026-12-06 22:00'));
    await db.as(off, (q) => q.query('select public.set_notify_settings(null, false, null)'));

    await tick('2026-12-07 08:03');
    expect(await alarmPushes(recorded, cid)).toHaveLength(0);
    expect(await alarmPushes(off, cid)).toHaveLength(0);
    expect(await alarmPushes(ok, cid)).toHaveLength(1);
    expect(await alarmPushes(limited, limitedCid)).toHaveLength(0);
    expect(await alarmPushes(owner, limitedCid)).toHaveLength(1);
    expect(await alarmPushes(owner, notYet)).toHaveLength(0);
    expect(await alarmPushes(owner, ended)).toHaveLength(0);
  });

  it('CHL-R20: chat_muted여도 보낸다', async () => {
    const { owner, gid, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await db.as(m, (q) => q.query('select public.set_chat_muted($1, true)', [gid]));
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:04' }]);
    await tick('2026-12-07 08:04');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
  });

  it('CHL-R20: 예산형도 보낸다', async () => {
    const { owner, cid, members } = await setup({
      members: 1,
      challenge: {
        type: 'budget',
        goal_value: null,
        budget_amount: 50000,
        fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', required: true }],
        metric_field_key: 'amount',
      },
    });
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:05' }]);
    await tick('2026-12-07 08:05');
    expect(await alarmPushes(members[0]!, cid)).toHaveLength(1);
  });

  it('CHL-R20: 그룹을 나간(내보내진) 참여자에게는 보내지 않는다', async () => {
    const { owner, gid, cid, members } = await setup({ members: 3 });
    const [kicked, left, later] = members as [string, string, string];
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:06' }], 10, 2);
    await db.as(owner, (q) => q.query('select public.kick_member($1, $2)', [gid, kicked]));
    await db.as(left, (q) => q.query('select public.leave_group($1)', [gid]));

    await tick('2026-12-07 08:06');
    expect(await alarmPushes(kicked, cid)).toHaveLength(0);
    expect(await alarmPushes(left, cid)).toHaveLength(0);
    expect(await alarmPushes(later, cid)).toHaveLength(1);

    // 다시 알림 회차에도 다시 확인한다
    await db.as(owner, (q) => q.query('select public.kick_member($1, $2)', [gid, later]));
    await tick('2026-12-07 08:16');
    expect(await alarmPushes(later, cid)).toHaveLength(1);
    expect((await runsOf(later, cid))[0]).toMatchObject({ stopped: 'done', next_at: null });
    expect(await alarmPushes(owner, cid)).toHaveLength(2);
  });

  it('CHL-R20: tick이 늦게 돌아도(08:03) 08:00 알림은 한 번 보낸다', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, MON_8, 10, 1);
    await tick('2026-12-07 08:03');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    // 다시 알림은 실제로 보낸 분(08:03) 기준
    expect((await runsOf(m, cid))[0]).toMatchObject({ day_key: '2026-12-07', sent_count: 1, stopped: null });
    expect(Date.parse((await runsOf(m, cid))[0]!.next_at!)).toBe(Date.parse(kst('2026-12-07 08:13')));
    // 다음 tick에서 같은 알림을 또 보내지 않는다
    await tick('2026-12-07 08:04');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
  });

  it('CHL-R20: 늦은 tick이 새벽 4시 전 알림을 잡으면 그 분 기준 day_key와 요일을 쓴다', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    // 월 03:59 알림(day_key 일 12-06). 04:02 tick이 잡는다
    await setAlarms(owner, cid, [{ weekdays: [1], time: '03:59' }]);
    await tick('2026-12-07 04:02');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    expect((await runsOf(m, cid))[0]!.day_key).toBe('2026-12-06');
    // 일 23:58 알림은 월 00:01 tick이 잡고 요일은 일요일 기준
    const { owner: o2, cid: c2, members: ms2 } = await setup({ members: 1 });
    await setAlarms(o2, c2, [{ weekdays: [7], time: '23:58' }]);
    await tick('2026-12-07 00:01');
    expect(await alarmPushes(ms2[0]!, c2)).toHaveLength(1);
    expect((await runsOf(ms2[0]!, c2))[0]!.day_key).toBe('2026-12-06');
  });

  it('CHL-R20: 5분이 지난 알림은 늦게 보내지 않는다', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    await setAlarms(owner, cid, MON_8);
    await tick('2026-12-07 08:06');
    expect(await alarmPushes(members[0]!, cid)).toHaveLength(0);
    expect(await runsOf(members[0]!, cid)).toHaveLength(0);
  });

  it('CHL-R20: 알림 시각 뒤에 넣은 알림은 그 시각 것을 늦게 보내지 않는다', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await db.setNow(kst('2026-12-07 08:02'));
    await setAlarms(owner, cid, MON_8);
    await tick('2026-12-07 08:03');
    expect(await alarmPushes(m, cid)).toHaveLength(0);
    // 같은 분 안에 넣은 알림은 보낸다
    const { owner: o2, cid: c2, members: ms2 } = await setup({ members: 1 });
    await db.setNow(new Date(Date.parse(kst('2026-12-07 08:44')) + 30_000).toISOString());
    await setAlarms(o2, c2, [{ weekdays: [1], time: '08:44' }]);
    await tick('2026-12-07 08:45');
    expect(await alarmPushes(ms2[0]!, c2)).toHaveLength(1);
    // 다음 주에는 제시각에 온다
    await tick('2026-12-14 08:00');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
  });
});

describe('다시 알림(CHL-R21)', () => {
  it('CHL-R21: 10분 간격 2번이면 08:10, 08:20에 더 보내고 08:30에는 done', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, MON_8, 10, 2);

    await tick('2026-12-07 08:00');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    await tick('2026-12-07 08:09');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    await tick('2026-12-07 08:10');
    expect(await alarmPushes(m, cid)).toHaveLength(2);
    await tick('2026-12-07 08:20');
    expect(await alarmPushes(m, cid)).toHaveLength(3);
    await tick('2026-12-07 08:30');
    const pushes = await alarmPushes(m, cid);
    expect(pushes).toHaveLength(3);
    expect(new Set(pushes.map((p) => p.body))).toEqual(new Set(["'헬스 30일' 기록할 시간이에요"]));
    expect(await runsOf(m, cid)).toEqual([expect.objectContaining({ sent_count: 3, stopped: 'done', next_at: null })]);
  });

  it('CHL-R21: 08:05에 기록하면 08:10 다시 알림 없음(recorded)', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, MON_8, 10, 3);
    await tick('2026-12-07 08:00');
    await recordAt(db, m, cid, kst('2026-12-07 08:05'));
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: 'recorded', next_at: null });

    await tick('2026-12-07 08:10');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    expect(await alarmPushes(owner, cid)).toHaveLength(2);
  });

  it('CHL-R21: dismiss 뒤 다시 알림 없음, 다음 날 알림은 옴', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1, 2], time: '08:00' }], 10, 3);
    await tick('2026-12-07 08:00');
    const runId = (await alarmPushes(m, cid))[0]!.data.runId as string;

    await db.as(m, (q) => q.query('select public.dismiss_challenge_alarm($1)', [runId]));
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: 'dismissed', next_at: null });
    // 이미 멈췄으면 아무것도 안 함
    await db.as(m, (q) => q.query('select public.dismiss_challenge_alarm($1)', [runId]));
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: 'dismissed' });

    await tick('2026-12-07 08:10');
    expect(await alarmPushes(m, cid)).toHaveLength(1);

    await tick('2026-12-08 08:00');
    expect(await alarmPushes(m, cid)).toHaveLength(2);
    expect((await runsOf(m, cid)).map((r) => [r.day_key, r.stopped])).toEqual([
      ['2026-12-07', 'dismissed'],
      ['2026-12-08', null],
    ]);
  });

  it('CHL-R21: 남의 run은 dismiss 못함', async () => {
    const { owner, cid, members } = await setup({ members: 2 });
    const [a, b] = members as [string, string];
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:07' }], 10, 1);
    await tick('2026-12-07 08:07');
    const runId = (await runsOf(a, cid))[0]!.id;

    await db.as(b, (q) => q.query('select public.dismiss_challenge_alarm($1)', [runId]));
    expect((await runsOf(a, cid))[0]!.stopped).toBeNull();
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.dismiss_challenge_alarm($1)', [runId])))).toBe(
      '42501',
    );

    await tick('2026-12-07 08:17');
    expect(await alarmPushes(a, cid)).toHaveLength(2);
  });

  it('CHL-R21: 다시 알림 끔이면 첫 알림만', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:08' }]);
    await tick('2026-12-07 08:08');
    for (const t of ['08:18', '08:28', '09:08']) await tick(`2026-12-07 ${t}`);
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    expect((await runsOf(m, cid))[0]).toMatchObject({ sent_count: 1, stopped: 'done', next_at: null });
  });
});

describe('다시 알림 멈춤(CHL-R21)', () => {
  it('CHL-R21: 하루(새벽 4시)가 바뀌면 다시 알림은 done', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1], time: '03:40' }], 30, 3);
    await tick('2026-12-07 03:40');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    expect((await runsOf(m, cid))[0]).toMatchObject({ day_key: '2026-12-06', stopped: null });

    await tick('2026-12-07 04:10');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    expect(await runsOf(m, cid)).toEqual([
      expect.objectContaining({ day_key: '2026-12-06', sent_count: 1, stopped: 'done', next_at: null }),
    ]);
  });

  it('CHL-R21: 다시 알림 때 챌린지 알림을 껐으면 done', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1], time: '09:00' }], 10, 3);
    await tick('2026-12-07 09:00');
    expect(await alarmPushes(m, cid)).toHaveLength(1);

    await db.as(m, (q) => q.query('select public.set_notify_settings(null, false, null)'));
    await tick('2026-12-07 09:10');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    expect((await runsOf(m, cid))[0]).toMatchObject({ sent_count: 1, stopped: 'done', next_at: null });
    expect(await alarmPushes(owner, cid)).toHaveLength(2);
  });

  it('CHL-R21: 다시 알림 때 기록 제한을 다 채웠으면 done', async () => {
    const { owner, cid, members } = await setup({
      members: 1,
      challenge: { record_limit: { mode: 'interval', value: 12 } },
    });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1], time: '09:05' }], 10, 3);
    await tick('2026-12-07 09:05');
    expect(await alarmPushes(m, cid)).toHaveLength(1);

    // 전날(day_key 12-06) 21:30 기록이 들어온다(늦게 올라온 기록). 오늘 기록은 아니지만 12시간 안이라 지금 기록할 수 없다
    await recordAt(db, m, cid, kst('2026-12-06 21:30'));
    expect((await runsOf(m, cid))[0]).toMatchObject({ stopped: null });
    await tick('2026-12-07 09:15');
    expect(await alarmPushes(m, cid)).toHaveLength(1);
    expect((await runsOf(m, cid))[0]).toMatchObject({ sent_count: 1, stopped: 'done', next_at: null });
  });
});

describe('보안', () => {
  it('SEC: challenge_alarm_tick은 authenticated가 부를 수 없다', async () => {
    const u = await onboarded();
    expect(await pgErrorCode(db.as(u, (q) => q.query('select public.challenge_alarm_tick()')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.challenge_alarm_tick()')))).toBe('42501');
    for (const fn of [
      'public.record_limit_full(uuid, uuid, timestamptz)',
      'public.challenge_alarm_tick()',
      'public.challenge_alarm_block(uuid, uuid, date, timestamptz)',
      'public.challenge_alarm_push(uuid)',
      'public.alarm_weekdays_valid(smallint[])',
    ]) {
      const r = await db.admin.query<{ ok: boolean }>(
        `select has_function_privilege('authenticated', $1, 'execute') as ok`,
        [fn],
      );
      expect(r.rows[0]!.ok).toBe(false);
    }
  });

  it('SEC: 다른 그룹 사용자는 challenge_alarms 0행', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    await setAlarms(owner, cid, MON_8);
    const outsider = await onboarded();
    await db.seedGroup(outsider, []);
    const sel = (uid: string) =>
      db.as(uid, (q) => q.query('select id from public.challenge_alarms where challenge_id = $1', [cid]));
    expect((await sel(outsider)).rows).toHaveLength(0);
    expect((await sel(members[0]!)).rows).toHaveLength(1);
  });

  it('SEC: 같은 그룹 다른 사용자는 challenge_alarm_runs 0행', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:09' }]);
    await tick('2026-12-07 08:09');
    const sel = (uid: string) =>
      db.as(uid, (q) =>
        q.query<{ user_id: string }>('select user_id::text as user_id from public.challenge_alarm_runs'),
      );
    expect((await sel(m)).rows).toEqual([{ user_id: m }]);
    expect((await sel(owner)).rows).toEqual([{ user_id: owner }]);
  });

  it('SEC: challenge_alarms·challenge_alarm_runs 직접 insert/update/delete 거부', async () => {
    const { owner, cid } = await setup();
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:10' }]);
    await tick('2026-12-07 08:10');
    const alarmId = (
      await db.admin.query<{ id: string }>(
        'select id::text as id from public.challenge_alarms where challenge_id = $1',
        [cid],
      )
    ).rows[0]!.id;
    const runId = (await runsOf(owner, cid))[0]!.id;

    for (const sql of [
      [`insert into public.challenge_alarms (challenge_id, weekdays, at_time) values ($1, '{2}', '09:00')`, cid],
      [`update public.challenge_alarms set at_time = '03:00' where id = $1`, alarmId],
      [`delete from public.challenge_alarms where id = $1`, alarmId],
      [
        `insert into public.challenge_alarm_runs (alarm_id, user_id, day_key, sent_count) values ($1, '${owner}', '2026-12-08', 1)`,
        alarmId,
      ],
      [`update public.challenge_alarm_runs set sent_count = 9, next_at = now() where id = $1`, runId],
      [`delete from public.challenge_alarm_runs where id = $1`, runId],
    ] as const) {
      expect(await pgErrorCode(db.as(owner, (q) => q.query(sql[0], [sql[1]])))).toBe('42501');
    }
    expect(await alarmsOf(cid)).toEqual([{ weekdays: [1], at_time: '08:10:00' }]);
    expect((await runsOf(owner, cid))[0]).toMatchObject({ sent_count: 1, stopped: 'done' });
  });

  it('SOC-R13: 챌린지 알림 회차가 있는 사용자도 계정 삭제가 끝까지 된다', async () => {
    const { owner, cid, members } = await setup({ members: 1 });
    const m = members[0]!;
    await setAlarms(owner, cid, [{ weekdays: [1], time: '08:11' }], 10, 1);
    await tick('2026-12-07 08:11');
    expect(await runsOf(m, cid)).toHaveLength(1);

    await db.asService((q) => q.query('select public.delete_account_data($1)', [m]));
    expect(await runsOf(m, cid)).toHaveLength(0);
    expect((await db.admin.query('select 1 from public.profiles where id = $1', [m])).rows).toHaveLength(0);

    // 탈퇴한 사람의 회차만 지워지고 다른 참여자 회차는 그대로 돈다
    await tick('2026-12-07 08:21');
    expect(await alarmPushes(owner, cid)).toHaveLength(2);
  });
});

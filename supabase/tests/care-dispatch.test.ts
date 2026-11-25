/**
 * 챙겨주기 발송 대상 선정·반복·확인·미확인·받지 못할 수 있음 안내(07-care, Task 3). CARE-R2~R5, R7, R13
 * 시각은 setNow로 고정한다. 2026-11-24는 화요일이다.
 * DB는 파일 안에서 공유하므로 발송 결과는 그 테스트에서 만든 사용자·인스턴스로만 거른다.
 */
import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.setNow(null);
  await db.close();
});

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

// KST 기준 시각(UTC로 환산해서 고정)
const TUE_0850 = '2026-11-23T23:50:00Z'; // 화 08:50 KST
const at = (kstHms: string, day = '2026-11-24') => new Date(`${day}T${kstHms}+09:00`).toISOString();
const TUE_09 = at('09:00:00');

type Opts = { times?: string[]; interval?: number; repeats?: number; message?: string };

async function create(sender: string, receiver: string, gid: string, o: Opts = {}): Promise<string> {
  return db.as(sender, async (q) => {
    const r = await q.query<{ id: string }>(
      `insert into public.care_reminders (group_id, sender_id, receiver_id, days, times, repeat_interval_min, max_repeats, message)
       values ($1, $2, $3, array[1,2,3,4,5,6,7]::smallint[], $4::time[], $5, $6, $7) returning id::text`,
      [gid, sender, receiver, o.times ?? ['09:00'], o.interval ?? 5, o.repeats ?? 3, o.message ?? '약 드세요'],
    );
    return r.rows[0]!.id;
  });
}

/** 받는 사람에게 토큰을 주고 last_seen_at을 정한다(관리자로) */
async function reachable(uid: string, lastSeen: string | null = TUE_0850) {
  await db.admin.query(`insert into public.push_tokens (token, user_id, platform) values ($1, $2, 'ios')`, [
    `ExpoPushToken[${uid}]`,
    uid,
  ]);
  await db.admin.query(`update public.profiles set last_seen_at = $2 where id = $1`, [uid, lastSeen]);
}

async function setup(opts: { tokens?: boolean } = {}) {
  const mom = await onboarded('엄마');
  const kid = await onboarded('다은');
  const other = await onboarded('이모');
  const gid = await db.seedGroup(mom, [kid, other]);
  if (opts.tokens ?? true) await reachable(kid);
  return { mom, kid, other, gid };
}

const respond = (uid: string, id: string, accept: boolean) =>
  db.as(uid, (q) => q.query(`select public.respond_care_request($1, $2)`, [id, accept]));

/** 화 08:50에 만들고 수락한 active 알림(화 09:00, 수 09:00 인스턴스) */
async function activeReminder(o: Opts & { tokens?: boolean } = {}) {
  await db.setNow(TUE_0850);
  const s = await setup({ tokens: o.tokens });
  const id = await create(s.mom, s.kid, s.gid, o);
  await respond(s.kid, id, true);
  return { ...s, id, inst: await instanceAt(id, '11-24 09:00') };
}

async function instanceAt(reminderId: string, kst: string): Promise<string> {
  const r = await db.admin.query<{ id: string }>(
    `select id::text from public.care_reminder_instances
     where reminder_id = $1 and to_char(scheduled_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') = $2`,
    [reminderId, kst],
  );
  return r.rows[0]!.id;
}

type Inst = { status: string; sent_count: number; acknowledged: boolean };
const inst = async (id: string): Promise<Inst> =>
  (
    await db.admin.query<Inst>(
      `select status, sent_count, acknowledged_at is not null as acknowledged from public.care_reminder_instances where id = $1`,
      [id],
    )
  ).rows[0]!;

/** 함수 소스(소문자, `--` 주석 제거). 주석 속 문자열로 소스 검사가 통과하지 않게 한다 */
const fnSrc = async (sig: string) =>
  (
    await db.admin.query<{ src: string }>(`select pg_get_functiondef($1::regprocedure) as src`, [sig])
  ).rows[0]!.src.replace(/--[^\n]*/g, '').toLowerCase();

const dispatch = () => db.admin.query(`select public.care_dispatch_due()`);
const markMissed = () => db.admin.query(`select public.care_mark_missed()`);
const tick = () =>
  db.asService(
    async (q) => (await q.query<{ r: { sent: number; missed: number } }>(`select public.care_tick() as r`)).rows[0]!.r,
  );
const ack = (uid: string, instId: string) =>
  db.as(uid, (q) => q.query(`select public.acknowledge_reminder($1)`, [instId]));

/** 받는 사람에게 간 care_reminder 본문 */
const reminderBodies = async (kid: string) =>
  (await db.outbox({ userId: kid })).filter((r) => r.kind === 'care_reminder').map((r) => r.body);
/** 보호자에게 간 care_status 본문 */
const statusBodies = async (mom: string) =>
  (await db.outbox({ userId: mom })).filter((r) => r.kind === 'care_status').map((r) => r.body);
const ACCEPTED = "다은님이 '약 드세요' 알림을 수락했어요";
const UNREACHABLE = '다은님이 알림을 받지 못할 수 있어요';

describe('첫 발송', () => {
  it("CARE-R2: scheduled_at 1초 전이면 outbox 0행, 지나면 care_reminder 1행('약 드세요 (1/3)', category_id care_reminder), sent_count 1, status sending", async () => {
    const { mom, kid, gid, inst: i } = await activeReminder();
    await db.setNow(at('08:59:59'));
    await dispatch();
    expect(await reminderBodies(kid)).toEqual([]);

    await db.setNow(TUE_09);
    await dispatch();
    const out = (await db.outbox({ userId: kid })).filter((r) => r.kind === 'care_reminder');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      group_id: gid,
      title: '엄마님의 챙겨주기',
      body: '약 드세요 (1/3)',
      data: { kind: 'care_reminder', instanceId: i },
    });
    const extra = await db.admin.query<{ category_id: string; thread_id: string | null }>(
      `select category_id, thread_id from public.push_outbox where id = $1`,
      [out[0]!.id],
    );
    expect(extra.rows[0]).toEqual({ category_id: 'care_reminder', thread_id: null });
    expect(await inst(i)).toEqual({ status: 'sending', sent_count: 1, acknowledged: false });
    // 토큰이 있고 최근에 접속했으면 안내 없음
    expect(await statusBodies(mom)).toEqual([ACCEPTED]);
  });

  it('CARE-R2: pending·declined·stopped·enabled=false 알림의 인스턴스는 발송되지 않음', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, other, gid } = await setup();
    await reachable(other);
    const addInstance = (id: string) =>
      db.admin.query(
        `insert into public.care_reminder_instances (reminder_id, scheduled_at) values ($1, $2)
         on conflict (reminder_id, scheduled_at) do update set status = 'pending', sent_count = 0`,
        [id, TUE_09],
      );
    // pending(수락 전)
    const pending = await create(mom, kid, gid);
    await addInstance(pending);
    // declined
    const declined = await create(mom, other, gid);
    await respond(other, declined, false);
    await addInstance(declined);
    // stopped_by_receiver
    const stopped = await create(mom, kid, gid, { message: '물 드세요' });
    await respond(kid, stopped, true);
    await db.as(kid, (q) => q.query(`select public.stop_care_reminder($1)`, [stopped]));
    await addInstance(stopped);
    // enabled = false(꺼진 알림)
    const off = await create(mom, other, gid, { message: '문 잠갔니' });
    await respond(other, off, true);
    await db.as(mom, (q) => q.query(`update public.care_reminders set enabled = false where id = $1`, [off]));
    await addInstance(off);

    await db.setNow(TUE_09);
    await dispatch();
    expect(await reminderBodies(kid)).toEqual([]);
    expect(await reminderBodies(other)).toEqual([]);
  });
});

describe('반복 발송', () => {
  it("CARE-R3: 간격 10분이면 9분 뒤 0행, 10분 뒤 '(2/3)'", async () => {
    const { kid, inst: i } = await activeReminder({ interval: 10 });
    await db.setNow(TUE_09);
    await dispatch();
    await db.setNow(at('09:09:00'));
    await dispatch();
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)']);
    await db.setNow(at('09:10:00'));
    await dispatch();
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)', '약 드세요 (2/3)']);
    expect((await inst(i)).sent_count).toBe(2);
  });

  it("CARE-R3: max_repeats 3이면 '(4/3)'은 나오지 않음", async () => {
    const { kid, inst: i } = await activeReminder();
    for (const t of ['09:00:00', '09:05:00', '09:10:00', '09:15:00', '09:20:00']) {
      await db.setNow(at(t));
      await dispatch();
    }
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)', '약 드세요 (2/3)', '약 드세요 (3/3)']);
    expect((await inst(i)).sent_count).toBe(3);
  });

  // PGlite는 연결이 하나라 진짜 동시 호출은 못 돌린다. 순차 호출로 확인하고, 잠금은 아래 소스 검사로 본다.
  it('CARE-R3: 같은 시각 두 번 care_tick 해도 회차는 한 번만', async () => {
    const { kid, inst: i } = await activeReminder();
    await db.setNow(TUE_09);
    const first = await tick();
    expect(first.sent).toBeGreaterThanOrEqual(1);
    await tick();
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)']);
    expect((await inst(i)).sent_count).toBe(1);
  });

  it('CARE-R3: 발송은 인스턴스를 for update skip locked로 잡고 outbox보다 sent_count를 먼저 올린다', async () => {
    const src = await fnSrc('public.care_dispatch_due(int)');
    expect(src).toMatch(/from public\.care_reminder_instances i\s[\s\S]*\sfor update of i skip locked\s/);
    const bump = src.indexOf('sent_count = i.sent_count + 1');
    const insert = src.indexOf('insert into public.push_outbox');
    expect(bump).toBeGreaterThan(-1);
    expect(insert).toBeGreaterThan(bump);
  });
});

describe('미확인', () => {
  async function sentThree(o: Opts = {}) {
    const r = await activeReminder(o);
    for (const t of ['09:00:00', '09:05:00', '09:10:00']) {
      await db.setNow(at(t));
      await dispatch();
    }
    return r;
  }
  const MISSED = "다은님이 '약 드세요'를 확인하지 않았어요";

  it('CARE-R5: 3회 발송 후 간격이 지나면 missed와 missed 이벤트 1건, 다시 불러도 늘지 않음', async () => {
    const { mom, inst: i } = await sentThree();
    await db.setNow(at('09:15:00'));
    await markMissed();
    expect((await inst(i)).status).toBe('missed');
    expect(await statusBodies(mom)).toEqual([ACCEPTED, MISSED]);
    const missed = (await db.outbox({ userId: mom })).find((r) => r.body === MISSED)!;
    expect(missed.data).toMatchObject({ kind: 'care_status' });
    await markMissed();
    await tick();
    expect(await statusBodies(mom)).toEqual([ACCEPTED, MISSED]);
  });

  it('CARE-R5: 마지막 발송 직후(간격 전)에는 missed 아님', async () => {
    const { mom, inst: i } = await sentThree();
    await db.setNow(at('09:14:59'));
    await markMissed();
    expect((await inst(i)).status).toBe('sending');
    expect(await statusBodies(mom)).toEqual([ACCEPTED]);
  });

  it('CARE-R5: care_tick은 {sent, missed}를 돌려줌', async () => {
    const { mom } = await sentThree();
    await db.setNow(at('09:15:00'));
    const r = await tick();
    expect(r.missed).toBeGreaterThanOrEqual(1);
    expect(typeof r.sent).toBe('number');
    expect(await statusBodies(mom)).toEqual([ACCEPTED, MISSED]);
  });

  it('CARE-R6/R9: 그만 받기·꺼진 알림의 sending 인스턴스는 missed 이벤트 없이 canceled', async () => {
    const stopped = await sentThree();
    await db.as(stopped.kid, (q) => q.query(`select public.stop_care_reminder($1)`, [stopped.id]));
    const off = await sentThree();
    await db.as(off.mom, (q) => q.query(`update public.care_reminders set enabled = false where id = $1`, [off.id]));
    // RPC·트리거와 경쟁해 sending으로 남은 경우를 흉내 낸다
    for (const x of [stopped, off]) {
      await db.admin.query(`update public.care_reminder_instances set status = 'sending' where id = $1`, [x.inst]);
    }
    await db.setNow(at('09:15:00'));
    await tick();
    for (const x of [stopped, off]) {
      expect((await inst(x.inst)).status).toBe('canceled');
      expect(await statusBodies(x.mom)).not.toContain(MISSED);
    }
  });
});

describe('확인', () => {
  const ACKED = "다은님이 '약 드세요'를 확인했어요";

  it('CARE-R4: receiver가 확인하면 acknowledged, 이후 발송 0행, acknowledged 이벤트 1건', async () => {
    const { mom, kid, inst: i } = await activeReminder();
    await db.setNow(TUE_09);
    await dispatch();
    await db.setNow(at('09:02:00'));
    await ack(kid, i);
    expect(await inst(i)).toEqual({ status: 'acknowledged', sent_count: 1, acknowledged: true });
    await db.setNow(at('09:30:00'));
    await tick();
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)']);
    expect(await statusBodies(mom)).toEqual([ACCEPTED, ACKED]);
  });

  it('CARE-R4: 두 번 확인해도 이벤트 1건', async () => {
    const { mom, kid, inst: i } = await activeReminder();
    await db.setNow(TUE_09);
    await dispatch();
    await ack(kid, i);
    await ack(kid, i);
    expect(await statusBodies(mom)).toEqual([ACCEPTED, ACKED]);
  });

  it('CARE-R4: 보호자나 제3자가 확인하면 거부', async () => {
    const { mom, other, inst: i } = await activeReminder();
    await db.setNow(TUE_09);
    await dispatch();
    await expectPgError(ack(mom, i), 'care_not_receiver');
    await expectPgError(ack(other, i), 'care_not_found');
    await expectPgError(ack(mom, '00000000-0000-0000-0000-000000000000'), 'care_not_found');
    expect(await pgErrorCode(db.as(null, (q) => q.query(`select public.acknowledge_reminder($1)`, [i])))).toBe('42501');
    expect((await inst(i)).status).toBe('sending');
  });

  it('CARE-R4: canceled 인스턴스 확인은 care_instance_closed', async () => {
    const { kid, id, inst: i } = await activeReminder();
    await db.as(kid, (q) => q.query(`select public.stop_care_reminder($1)`, [id]));
    await expectPgError(ack(kid, i), 'care_instance_closed');
  });

  it('CARE-R4/R5: acknowledged 인스턴스는 missed가 되지 않음', async () => {
    const { mom, kid, inst: i } = await activeReminder();
    for (const t of ['09:00:00', '09:05:00', '09:10:00']) {
      await db.setNow(at(t));
      await dispatch();
    }
    await ack(kid, i);
    await db.setNow(at('09:15:00'));
    await markMissed();
    await tick();
    expect((await inst(i)).status).toBe('acknowledged');
    expect(await statusBodies(mom)).toEqual([ACCEPTED, ACKED]);
  });

  it('CARE-R4: missed 뒤 늦은 확인은 acknowledged로 바뀌고 보호자 이벤트 1건', async () => {
    const { mom, kid, inst: i } = await activeReminder();
    for (const t of ['09:00:00', '09:05:00', '09:10:00', '09:15:00']) {
      await db.setNow(at(t));
      await tick();
    }
    expect((await inst(i)).status).toBe('missed');
    await db.setNow(at('10:00:00'));
    await ack(kid, i);
    await ack(kid, i);
    expect(await inst(i)).toEqual({ status: 'acknowledged', sent_count: 3, acknowledged: true });
    expect(await statusBodies(mom)).toEqual([ACCEPTED, "다은님이 '약 드세요'를 확인하지 않았어요", ACKED]);
  });

  it('CARE-R4/R14: 그룹을 나가 끝난 알림의 missed 인스턴스 확인은 care_instance_closed, 이벤트 없음', async () => {
    const { mom, kid, gid, inst: i } = await activeReminder();
    for (const t of ['09:00:00', '09:05:00', '09:10:00', '09:15:00']) {
      await db.setNow(at(t));
      await tick();
    }
    expect((await inst(i)).status).toBe('missed');
    await db.as(kid, (q) => q.query('select public.leave_group($1)', [gid]));
    const before = await statusBodies(mom);
    await db.setNow(at('10:00:00'));
    await expectPgError(ack(kid, i), 'care_instance_closed');
    expect((await inst(i)).status).toBe('missed');
    expect(await statusBodies(mom)).toEqual(before);
  });

  it('CARE-R4/R9: 그만 받은 알림의 missed 인스턴스 확인은 care_instance_closed, 이벤트 없음', async () => {
    const { mom, kid, id, inst: i } = await activeReminder();
    for (const t of ['09:00:00', '09:05:00', '09:10:00', '09:15:00']) {
      await db.setNow(at(t));
      await tick();
    }
    await db.as(kid, (q) => q.query(`select public.stop_care_reminder($1)`, [id]));
    const before = await statusBodies(mom);
    await expectPgError(ack(kid, i), 'care_instance_closed');
    expect(await statusBodies(mom)).toEqual(before);
  });

  it('CARE-R4: 확인은 인스턴스 행을 for update로 잠근다', async () => {
    expect(await fnSrc('public.acknowledge_reminder(uuid)')).toMatch(
      /from public\.care_reminder_instances i\s[\s\S]*where i\.id = p_instance_id\s+for update of i;/,
    );
  });
});

describe('받지 못할 수 있음 안내', () => {
  it('CARE-R13: 토큰 0개면 발송 때 unreachable 이벤트 1건, 같은 날 두 번째 회차에는 없음, 다음 KST 날짜에는 다시 1건', async () => {
    const { mom, kid } = await activeReminder({ tokens: false });
    await db.admin.query(`update public.profiles set last_seen_at = $2 where id = $1`, [kid, TUE_0850]);
    await db.setNow(TUE_09);
    await dispatch();
    expect(await statusBodies(mom)).toEqual([ACCEPTED, UNREACHABLE]);
    // 못 받을 수 있어도 발송 행은 넣는다
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)']);
    await db.setNow(at('09:05:00'));
    await dispatch();
    expect(await reminderBodies(kid)).toHaveLength(2);
    expect(await statusBodies(mom)).toEqual([ACCEPTED, UNREACHABLE]);
    await db.setNow(at('09:00:00', '2026-11-25'));
    await dispatch();
    expect(await statusBodies(mom)).toEqual([ACCEPTED, UNREACHABLE, UNREACHABLE]);
    const warned = await db.admin.query<{ d: string }>(
      `select last_warned_on::text as d from public.care_reminders where receiver_id = $1`,
      [kid],
    );
    expect(warned.rows[0]!.d).toBe('2026-11-25');
  });

  it('CARE-R13: 안내 날짜는 KST 달력 날짜(UTC 날짜가 아님)', async () => {
    const { mom, id } = await activeReminder({ tokens: false });
    // 화 09:00 KST = 화 00:00 UTC. 화 08:59 KST(= 월 23:59 UTC)에 안내했다면 같은 KST 날이다.
    await db.setNow(at('08:59:00'));
    const first = await db.admin.query<{ v: boolean }>(`select public.care_warn_unreachable($1) as v`, [id]);
    expect(first.rows[0]!.v).toBe(true);
    await db.setNow(TUE_09);
    const second = await db.admin.query<{ v: boolean }>(`select public.care_warn_unreachable($1) as v`, [id]);
    expect(second.rows[0]!.v).toBe(false);
    expect(await statusBodies(mom)).toEqual([ACCEPTED, UNREACHABLE]);
  });

  it('CARE-R13: 안내는 알림 행을 for update skip locked로 잡는다(인스턴스를 잡은 발송과 교착 방지)', async () => {
    expect(await fnSrc('public.care_warn_unreachable(uuid)')).toMatch(
      /from public\.care_reminders where id = p_reminder_id for update skip locked;/,
    );
  });

  it('CARE-R13: 알림 행이 이미 오늘 안내했으면 발송은 안내를 다시 시도하지 않음', async () => {
    const { mom, id } = await activeReminder({ tokens: false });
    await db.setNow(TUE_09);
    await db.admin.query(`select public.care_warn_unreachable($1)`, [id]);
    await dispatch();
    expect(await statusBodies(mom)).toEqual([ACCEPTED, UNREACHABLE]);
  });

  it('CARE-R13: 안내는 app.care_rpc를 들어올 때 값으로 되돌린다', async () => {
    const { mom } = await activeReminder({ tokens: false });
    await db.setNow(TUE_09);
    const v = await db.asService(async (q) => {
      await q.query(`select set_config('app.care_rpc', 'x', true)`);
      await q.query(`select public.care_tick()`);
      return (await q.query<{ v: string }>(`select current_setting('app.care_rpc', true) as v`)).rows[0]!.v;
    });
    expect(v).toBe('x');
    expect(await statusBodies(mom)).toEqual([ACCEPTED, UNREACHABLE]);
  });

  it('CARE-R13: last_seen_at 14일 1분 전이면 안내, 13일이면 안내 없음', async () => {
    const old = await activeReminder({ tokens: false });
    await reachable(old.kid, new Date(Date.parse(TUE_09) - (14 * 24 * 60 + 1) * 60_000).toISOString());
    const recent = await activeReminder({ tokens: false });
    await reachable(recent.kid, new Date(Date.parse(TUE_09) - 13 * 24 * 60 * 60_000).toISOString());
    await db.setNow(TUE_09);
    await dispatch();
    expect(await statusBodies(old.mom)).toEqual([ACCEPTED, UNREACHABLE]);
    expect(await statusBodies(recent.mom)).toEqual([ACCEPTED]);
  });

  it('CARE-R13: last_seen_at이 null이면 안내', async () => {
    const { mom, kid } = await activeReminder({ tokens: false });
    await reachable(kid, null);
    await db.setNow(TUE_09);
    await dispatch();
    expect(await statusBodies(mom)).toEqual([ACCEPTED, UNREACHABLE]);
  });

  it('CARE-R13: care_receiver_reachable은 같은 그룹 사람에 대해 도달 가능 여부를 돌려줌', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, other, gid } = await setup();
    const check = (uid: string, receiver: string) =>
      db.as(uid, async (q) => {
        const r = await q.query<{ v: boolean }>(`select public.care_receiver_reachable($1, $2) as v`, [gid, receiver]);
        return r.rows[0]!.v;
      });
    expect(await check(mom, kid)).toBe(true);
    expect(await check(mom, other)).toBe(false); // 토큰 0개
  });

  it('CARE-R13: care_receiver_reachable은 다른 그룹 사람에 대해 care_not_member', async () => {
    await db.setNow(TUE_0850);
    const { mom, gid } = await setup();
    const outsider = await onboarded('행인');
    await reachable(outsider);
    await expectPgError(
      db.as(mom, (q) => q.query(`select public.care_receiver_reachable($1, $2)`, [gid, outsider])),
      'care_not_member',
    );
    // 호출자가 그 그룹 멤버가 아니어도 거부
    const { kid } = await setup();
    await expectPgError(
      db.as(outsider, (q) => q.query(`select public.care_receiver_reachable($1, $2)`, [gid, kid])),
      'care_not_member',
    );
  });

  it('CARE-R13: 나간 멤버가 care_receiver_reachable을 부르면 care_not_member', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, gid } = await setup();
    await db.as(mom, (q) => q.query(`select public.leave_group($1)`, [gid]));
    await expectPgError(
      db.as(mom, (q) => q.query(`select public.care_receiver_reachable($1, $2)`, [gid, kid])),
      'care_not_member',
    );
  });
});

describe('권한', () => {
  it('CARE-R7: authenticated는 end_care_for_member·care_generate_instances·is_active_member·care_blocked를 실행할 수 없음', async () => {
    const { mom, kid, gid } = await setup();
    for (const sql of [
      `select public.end_care_for_member('${gid}', '${kid}')`,
      `select public.care_generate_instances('${gid}', now(), now() + interval '1 day')`,
      `select public.is_active_member('${gid}', '${kid}')`,
      `select public.care_blocked('${kid}', '${mom}')`,
    ]) {
      expect(await pgErrorCode(db.as(mom, (q) => q.query(sql)))).toBe('42501');
      expect(await pgErrorCode(db.as(null, (q) => q.query(sql)))).toBe('42501');
    }
  });

  it('CARE-R7: authenticated는 care_tick·care_dispatch_due·care_mark_missed를 실행할 수 없음', async () => {
    const { mom } = await setup();
    for (const sql of [
      'select public.care_tick()',
      'select public.care_dispatch_due()',
      'select public.care_mark_missed()',
      `select public.care_receiver_unreachable('${mom}')`,
      `select public.care_warn_unreachable('${mom}')`,
    ]) {
      expect(await pgErrorCode(db.as(mom, (q) => q.query(sql)))).toBe('42501');
      expect(await pgErrorCode(db.as(null, (q) => q.query(sql)))).toBe('42501');
    }
  });

  it('CARE-R4: claim_push_batch가 care_reminder 행의 category_id를 돌려줌', async () => {
    const { kid } = await activeReminder();
    await db.setNow(TUE_09);
    await dispatch();
    const rows = await db.asService(async (q) => {
      const r = await q.query<{ user_id: string; category_id: string | null; data: Record<string, unknown> }>(
        `select user_id::text as user_id, category_id, data from public.claim_push_batch()`,
      );
      return r.rows;
    });
    const mine = rows.filter((r) => r.user_id === kid && r.data.kind === 'care_reminder');
    expect(mine).toHaveLength(1);
    expect(mine[0]!.category_id).toBe('care_reminder');
  });
});

describe('차단 자리 함수', () => {
  it('CARE-R2/SOC-R6: care_blocked가 true면 수락 요청 푸시와 반복 발송이 모두 막힘', async () => {
    const a = await activeReminder();
    const original = (
      await db.admin.query<{ src: string }>(
        `select pg_get_functiondef('public.care_blocked(uuid, uuid)'::regprocedure) as src`,
      )
    ).rows[0]!.src;
    // M5가 바꿔 끼울 자리 함수를 '항상 차단'으로 잠깐 바꾼다. 끝나면 원래 정의로 되돌린다.
    await db.admin.exec(`
      create or replace function public.care_blocked(p_receiver uuid, p_sender uuid)
      returns boolean language sql stable set search_path = '' as $$ select true $$;
    `);
    try {
      const requestsBefore = (await db.outbox({ userId: a.kid })).filter((r) => r.kind === 'care_request').length;
      await create(a.mom, a.kid, a.gid, { message: '물 드세요' });
      const requestsAfter = (await db.outbox({ userId: a.kid })).filter((r) => r.kind === 'care_request').length;
      expect(requestsAfter).toBe(requestsBefore);

      await db.setNow(TUE_09);
      await dispatch();
      expect(await reminderBodies(a.kid)).toEqual([]);
      expect(await inst(a.inst)).toEqual({ status: 'pending', sent_count: 0, acknowledged: false });
    } finally {
      await db.admin.exec(original);
    }
  });
});

describe('send-push 깨우기', () => {
  // kick_send_push를 호출 횟수만 세는 함수로 바꿔 끼운다. 끝나면 원래 정의로 되돌린다.
  let original = '';
  beforeAll(async () => {
    original = (
      await db.admin.query<{ src: string }>(`select pg_get_functiondef('public.kick_send_push()'::regprocedure) as src`)
    ).rows[0]!.src;
    await db.admin.exec(`
      create table public.test_kick_calls (n serial primary key);
      create or replace function public.kick_send_push() returns void
      language plpgsql security definer set search_path = '' as $$
      begin
        insert into public.test_kick_calls default values;
      end
      $$;
    `);
  });
  afterAll(async () => {
    await db.admin.exec(original);
    await db.admin.exec('drop table public.test_kick_calls');
  });
  const kicks = async () =>
    (await db.admin.query<{ n: number }>(`select count(*)::int as n from public.test_kick_calls`)).rows[0]!.n;
  const outboxCount = async () =>
    (await db.admin.query<{ n: number }>(`select count(*)::int as n from public.push_outbox`)).rows[0]!.n;

  it('CARE-R2/R13: 여러 알림이 한꺼번에 발송돼도 care_tick 한 번에 send-push는 한 번만 깨운다', async () => {
    // 받는 사람 토큰이 없어 회차마다 받지 못할 수 있음 안내도 같이 들어간다
    const a = await activeReminder({ tokens: false });
    const b = await activeReminder({ tokens: false });
    const c = await activeReminder({ tokens: false });
    await db.setNow(TUE_09);
    const before = await kicks();
    const r = await tick();
    expect(r.sent).toBeGreaterThanOrEqual(3);
    for (const x of [a, b, c]) {
      expect(await reminderBodies(x.kid)).toEqual(['약 드세요 (1/3)']);
      expect(await statusBodies(x.mom)).toEqual([ACCEPTED, UNREACHABLE]);
    }
    expect((await kicks()) - before).toBe(1);
  });

  it('CARE-R2: 넣은 행이 없으면 care_tick은 깨우지 않는다', async () => {
    await db.setNow(at('03:00:00', '2026-11-20'));
    const before = await kicks();
    const rows = await outboxCount();
    await tick();
    expect(await outboxCount()).toBe(rows);
    expect((await kicks()) - before).toBe(0);
  });

  it('CARE-R2: care_tick이 끝나면 app.push_kick_defer는 들어올 때 값으로 돌아온다', async () => {
    await db.setNow(TUE_09);
    const v = await db.asService(async (q) => {
      await q.query(`select set_config('app.push_kick_defer', 'x', true)`);
      await q.query(`select public.care_tick()`);
      return (await q.query<{ v: string }>(`select current_setting('app.push_kick_defer', true) as v`)).rows[0]!.v;
    });
    expect(v).toBe('x');
  });

  it('CHAT-R8: 채팅 메시지 insert는 여전히 문장 하나에 한 번 깨운다', async () => {
    const { mom, kid, gid } = await setup();
    const before = await kicks();
    await db.admin.query(
      `insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', '안녕')`,
      [gid, mom],
    );
    expect((await db.outbox({ userId: kid })).filter((r) => r.kind === 'chat')).toHaveLength(1);
    expect((await kicks()) - before).toBe(1);
  });
});

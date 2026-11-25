/**
 * 챙겨주기 테이블·제약·RLS와 보내기(07-care, Task 1, ADR-0022). CARE-R1, R2, R7, R9, R11~R13, R15
 * 챙겨주기 한 건 = 보내기 한 번. send_care가 행을 sending·sent_count 1로 넣고 첫 회차 푸시를 바로 outbox에 넣는다.
 */
import { createTestDb, expectPgError, pgErrorCode, type Queryable, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.setNow(null);
  await db.close();
});

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });
const NOW = '2026-11-24T00:00:00.000Z';

type Opts = { message?: string; emoji?: string | null; interval?: number; repeats?: number };

/** sender 권한으로 send_care를 부른다 */
async function send(sender: string, gid: string, receiver: string, o: Opts = {}) {
  return db.as(sender, async (q) => {
    const r = await q.query<{ reminder_id: string; may_not_receive: boolean }>(
      `select reminder_id::text, may_not_receive from public.send_care($1, $2, $3, $4, $5, $6)`,
      [gid, receiver, o.message ?? '약 드세요', o.emoji ?? null, o.interval ?? 10, o.repeats ?? 3],
    );
    return r.rows[0]!;
  });
}

async function setup() {
  const mom = await onboarded('엄마');
  const kid = await onboarded('다은');
  const other = await onboarded('이모');
  const outsider = await onboarded('행인');
  const gid = await db.seedGroup(mom, [kid, other]);
  return { mom, kid, other, outsider, gid };
}

/** 같은 쌍에는 다시 알리는 중인 것이 1건뿐이라(CARE-R16), 여러 번 보내는 준비 단계에서 앞 것을 끝낸다 */
/** 같은 사람에게는 10분에 1번만 새로 보내므로(CARE-R19) 만든 시각도 10분 앞으로 돌린다 */
const endSending = (sender: string) =>
  db.admin.query(
    `update public.care_reminders
     set status = case when status = 'sending' then 'canceled' else status end,
         created_at = created_at - interval '10 minutes'
     where sender_id = $1`,
    [sender],
  );

const careReminders = async (uid: string) =>
  (await db.outbox({ userId: uid })).filter((r) => r.kind === 'care_reminder');

describe('보내기', () => {
  it("CARE-R1/R2: 같은 그룹 멤버에게 보내면 sending, sent_count 1, 받는 사람에게 care_reminder outbox 1행('엄마님의 챙겨주기', '약 드세요 (1/3)', category_id care_reminder)", async () => {
    await db.setNow(NOW);
    const { mom, kid, gid } = await setup();
    const { reminder_id: id } = await send(mom, gid, kid, { message: '약 드세요', interval: 10, repeats: 3 });
    const row = await db.admin.query(
      `select status, sent_count, last_sent_at = $2::timestamptz as sent_now, acknowledged_at, emoji,
              repeat_interval_min, max_repeats, message, sender_id::text, receiver_id::text, group_id::text
       from public.care_reminders where id = $1`,
      [id, NOW],
    );
    expect(row.rows[0]).toEqual({
      status: 'sending',
      sent_count: 1,
      sent_now: true,
      acknowledged_at: null,
      emoji: null,
      repeat_interval_min: 10,
      max_repeats: 3,
      message: '약 드세요',
      sender_id: mom,
      receiver_id: kid,
      group_id: gid,
    });
    const out = await db.outbox({ userId: kid });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      kind: 'care_reminder',
      group_id: gid,
      title: '엄마님의 챙겨주기',
      body: '약 드세요 (1/3)',
      data: { kind: 'care_reminder', reminderId: id },
    });
    const extra = await db.admin.query(`select category_id, thread_id from public.push_outbox where id = $1`, [
      out[0]!.id,
    ]);
    expect(extra.rows[0]).toEqual({ category_id: 'care_reminder', thread_id: null });
    expect(await db.outbox({ userId: mom })).toHaveLength(0);
    await db.setNow(null);
  });

  it('CARE-R15: 이모지를 고르면 본문 앞에 붙고, 빈 문자열은 null로 저장', async () => {
    const { mom, kid, gid } = await setup();
    const withEmoji = await send(mom, gid, kid, { message: '물 드세요', emoji: '💧', repeats: 2 });
    await endSending(mom);
    const empty = await send(mom, gid, kid, { message: '식사하셨어요?', emoji: '', repeats: 1 });
    await endSending(mom);
    const blank = await send(mom, gid, kid, { message: '식사하셨어요?', emoji: '  ', repeats: 1 });
    const emojis = await db.admin.query<{ id: string; emoji: string | null }>(
      `select id::text, emoji from public.care_reminders where id = any ($1::uuid[])`,
      [[withEmoji.reminder_id, empty.reminder_id, blank.reminder_id]],
    );
    const byId = Object.fromEntries(emojis.rows.map((r) => [r.id, r.emoji]));
    expect(byId[withEmoji.reminder_id]).toBe('💧');
    expect(byId[empty.reminder_id]).toBeNull();
    expect(byId[blank.reminder_id]).toBeNull();
    expect((await careReminders(kid)).map((r) => r.body)).toEqual([
      '💧 물 드세요 (1/2)',
      '식사하셨어요? (1/1)',
      '식사하셨어요? (1/1)',
    ]);
  });

  it('CARE-R1: 다른 그룹 사람을 받는 사람으로 지정하면 care_not_member', async () => {
    const { mom, outsider, gid } = await setup();
    await expectPgError(send(mom, gid, outsider), 'care_not_member');
    expect(await db.outbox({ userId: outsider })).toHaveLength(0);
  });

  it('CARE-R1: 나간 멤버(left_at)를 지정하면 care_not_member', async () => {
    const { mom, kid, gid } = await setup();
    await db.admin.query(`update public.group_members set left_at = now() where group_id = $1 and user_id = $2`, [
      gid,
      kid,
    ]);
    await expectPgError(send(mom, gid, kid), 'care_not_member');
  });

  it('CARE-R1: 나간 보호자가 보내면 care_not_member', async () => {
    const { mom, kid, gid } = await setup();
    await db.admin.query(`update public.group_members set left_at = now() where group_id = $1 and user_id = $2`, [
      gid,
      mom,
    ]);
    await expectPgError(send(mom, gid, kid), 'care_not_member');
    expect(await db.outbox({ userId: kid })).toHaveLength(0);
  });

  it('CARE-R1: 자기 자신은 care_self_receiver', async () => {
    const { mom, gid } = await setup();
    await expectPgError(send(mom, gid, mom), 'care_self_receiver');
  });
});

describe('그만 받기와 보내기', () => {
  it('CARE-R9: 그만 받은 보호자가 보내면 care_stopped, outbox 0행', async () => {
    const { mom, kid, gid } = await setup();
    await db.admin.query(`insert into public.care_stops (group_id, receiver_id, sender_id) values ($1, $2, $3)`, [
      gid,
      kid,
      mom,
    ]);
    await expectPgError(send(mom, gid, kid), 'care_stopped');
    expect(await db.outbox({ userId: kid })).toHaveLength(0);
    const rows = await db.admin.query(`select 1 from public.care_reminders where sender_id = $1`, [mom]);
    expect(rows.rows).toHaveLength(0);
  });

  it('CARE-R9: 다른 그룹에서는 그만 받기와 상관없이 보낼 수 있음', async () => {
    const { mom, kid, other, gid } = await setup();
    const gid2 = await db.seedGroup(mom, [kid], '친척');
    await db.admin.query(`insert into public.care_stops (group_id, receiver_id, sender_id) values ($1, $2, $3)`, [
      gid,
      kid,
      mom,
    ]);
    await expect(send(mom, gid2, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    // 같은 그룹의 다른 보호자도 영향 없음
    await expect(send(other, gid, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    expect(await careReminders(kid)).toHaveLength(2);
  });
});

describe('보내기 제한', () => {
  it('CARE-R16: 같은 보호자가 같은 받는 사람에게 다시 알리는 중인 챙겨주기가 있으면 care_already_sending, outbox 그대로', async () => {
    const { mom, kid, gid } = await setup();
    await send(mom, gid, kid);
    await expectPgError(send(mom, gid, kid, { message: '물 드세요' }), 'care_already_sending');
    expect(await careReminders(kid)).toHaveLength(1);
    const rows = await db.admin.query(`select 1 from public.care_reminders where sender_id = $1`, [mom]);
    expect(rows.rows).toHaveLength(1);
  });

  it('CARE-R16: 확인·미확인·취소로 끝나면 같은 받는 사람에게 다시 보낼 수 있음', async () => {
    const { mom, kid, gid } = await setup();
    for (const end of ['acknowledged', 'missed', 'canceled']) {
      const { reminder_id } = await send(mom, gid, kid);
      await db.admin.query(`update public.care_reminders set status = $2 where id = $1`, [reminder_id, end]);
      await endSending(mom); // 10분 간격(CARE-R19)만 넘긴다. 상태는 위에서 정한 그대로다
    }
    await expect(send(mom, gid, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    expect(await careReminders(kid)).toHaveLength(4);
  });

  it('CARE-R16: 다른 그룹에서도 같은 받는 사람에게는 1건만, 다른 받는 사람이나 다른 보호자는 따로 보낼 수 있음', async () => {
    const { mom, kid, other, gid } = await setup();
    const gid2 = await db.seedGroup(mom, [kid], '친척');
    await send(mom, gid, kid);
    await expectPgError(send(mom, gid2, kid), 'care_already_sending');
    await expect(send(mom, gid, other)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    await expect(send(other, gid, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    expect(await careReminders(kid)).toHaveLength(2);
  });

  it('CARE-R16: 다시 알리는 중인 챙겨주기는 같은 보호자·받는 사람 쌍에 DB 제약으로 1건만', async () => {
    const { mom, kid, gid } = await setup();
    await send(mom, gid, kid);
    expect(
      await pgErrorCode(
        db.admin.query(
          `insert into public.care_reminders (group_id, sender_id, receiver_id, message, repeat_interval_min, max_repeats, sent_count)
           values ($1, $2, $3, '물 드세요', 10, 3, 1)`,
          [gid, mom, kid],
        ),
      ),
    ).toBe('23505');
  });
});

describe('다시 보내기 간격', () => {
  // 시각을 직접 움직인다. 끝나면 이 파일의 기본 시각(null)으로 돌린다.
  const at = (m: number) => db.setNow(new Date(Date.parse(NOW) + m * 60_000).toISOString());
  afterEach(() => db.setNow(null));

  it('CARE-R19: 같은 사람에게 10분 안에 새로 보내면 care_too_soon, 앞의 것이 끝났어도 같음', async () => {
    await at(0);
    const { mom, kid, gid } = await setup();
    const { reminder_id } = await send(mom, gid, kid);
    await db.admin.query(`update public.care_reminders set status = 'acknowledged' where id = $1`, [reminder_id]);
    await at(9.9);
    await expectPgError(send(mom, gid, kid), 'care_too_soon');
    expect(await careReminders(kid)).toHaveLength(1);
  });

  it('CARE-R19: 취소하고 바로 다시 보내도 care_too_soon', async () => {
    await at(0);
    const { mom, kid, gid } = await setup();
    const { reminder_id } = await send(mom, gid, kid);
    await db.as(mom, (q) => q.query(`select public.cancel_care($1)`, [reminder_id]));
    await at(1);
    await expectPgError(send(mom, gid, kid), 'care_too_soon');
    expect(await careReminders(kid)).toHaveLength(1);
  });

  it('CARE-R19: 10분이 지나면 다시 보낼 수 있고, 다른 그룹에서도 같은 간격을 따름', async () => {
    await at(0);
    const { mom, kid, gid } = await setup();
    const gid2 = await db.seedGroup(mom, [kid], '친척');
    const { reminder_id } = await send(mom, gid, kid);
    await db.as(mom, (q) => q.query(`select public.cancel_care($1)`, [reminder_id]));
    await at(5);
    await expectPgError(send(mom, gid2, kid), 'care_too_soon');
    await at(10);
    await expect(send(mom, gid2, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    expect(await careReminders(kid)).toHaveLength(2);
  });

  it('CARE-R19: 다른 받는 사람이나 다른 보호자는 간격과 상관없이 보낼 수 있음', async () => {
    await at(0);
    const { mom, kid, other, gid } = await setup();
    await send(mom, gid, kid);
    await at(1);
    await expect(send(mom, gid, other)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    await expect(send(other, gid, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
  });

  it('CARE-R16/R19: 다시 알리는 중이면 간격보다 care_already_sending이 먼저', async () => {
    await at(0);
    const { mom, kid, gid } = await setup();
    await send(mom, gid, kid);
    await at(1);
    await expectPgError(send(mom, gid, kid), 'care_already_sending');
  });
});

describe('하루 보내기 횟수', () => {
  // KST 02:00. 하루(day_key)는 KST 새벽 4시에 바뀐다(core-beliefs 12).
  const BASE = '2026-11-23T17:00:00.000Z';
  const at = (m: number) => db.setNow(new Date(Date.parse(BASE) + m * 60_000).toISOString());
  afterEach(() => db.setNow(null));

  /** 보내고 바로 끝낸다(CARE-R16을 넘기려고). 끝난 것도 하루 횟수에 든다 */
  const sendAndEnd = async (sender: string, gid: string, receiver: string, end = 'canceled') => {
    const { reminder_id } = await send(sender, gid, receiver);
    await db.admin.query(`update public.care_reminders set status = $2 where id = $1`, [reminder_id, end]);
  };

  it('CARE-R20: 같은 사람에게 하루 10번 보낸 뒤 11번째는 care_daily_limit(끝난 것·취소한 것·다른 그룹 포함)', async () => {
    await at(0);
    const { mom, kid, gid } = await setup();
    const gid2 = await db.seedGroup(mom, [kid], '친척');
    const ends = ['acknowledged', 'missed', 'canceled'];
    for (let i = 0; i < 10; i++) {
      await at(i * 10);
      await sendAndEnd(mom, i % 2 ? gid2 : gid, kid, ends[i % 3]);
    }
    await at(100);
    await expectPgError(send(mom, gid, kid), 'care_daily_limit');
    await expectPgError(send(mom, gid2, kid), 'care_daily_limit');
    expect(await careReminders(kid)).toHaveLength(10);
  });

  it('CARE-R20: 새벽 4시(KST)가 지나면 다시 10번 보낼 수 있음', async () => {
    await at(0);
    const { mom, kid, gid } = await setup();
    for (let i = 0; i < 10; i++) {
      await at(i * 10); // 02:00 ~ 03:30
      await sendAndEnd(mom, gid, kid);
    }
    await at(119); // 03:59
    await expectPgError(send(mom, gid, kid), 'care_daily_limit');
    await at(120); // 04:00
    await expect(send(mom, gid, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
  });

  it('CARE-R20: 다른 받는 사람이나 다른 보호자는 따로 센다', async () => {
    await at(0);
    const { mom, kid, other, gid } = await setup();
    for (let i = 0; i < 10; i++) {
      await at(i * 10);
      await sendAndEnd(mom, gid, kid);
    }
    await at(100);
    await expect(send(mom, gid, other)).resolves.toMatchObject({ reminder_id: expect.any(String) });
    await expect(send(other, gid, kid)).resolves.toMatchObject({ reminder_id: expect.any(String) });
  });

  it('CARE-R16/R19/R20: 다시 알리는 중이면 care_already_sending, 10분 안이면 care_too_soon이 하루 횟수보다 먼저', async () => {
    await at(0);
    const { mom, kid, gid } = await setup();
    for (let i = 0; i < 9; i++) {
      await at(i * 10);
      await sendAndEnd(mom, gid, kid);
    }
    await at(90);
    await send(mom, gid, kid); // 10번째, 다시 알리는 중
    await at(95);
    await expectPgError(send(mom, gid, kid), 'care_already_sending');
    await db.admin.query(`update public.care_reminders set status = 'canceled' where status = 'sending'`);
    await expectPgError(send(mom, gid, kid), 'care_too_soon');
  });
});

describe('제약', () => {
  it('CARE-R11/R12: 메시지 0자·51자·공백만, 간격 0·61, 횟수 0·11 거부, 메시지 50자·간격 1·60·횟수 1·10 허용', async () => {
    const { mom, kid, gid } = await setup();
    const bad: Opts[] = [
      { message: '' },
      { message: '가'.repeat(51) },
      { message: '   ' },
      { interval: 0 },
      { interval: 61 },
      { repeats: 0 },
      { repeats: 11 },
    ];
    for (const o of bad) {
      expect(await pgErrorCode(send(mom, gid, kid, o))).toBe('23514');
    }
    const good: Opts[] = [
      { message: '가'.repeat(50) },
      { interval: 1 },
      { interval: 60 },
      { repeats: 1 },
      { repeats: 10 },
    ];
    for (const o of good) {
      expect(await pgErrorCode(send(mom, gid, kid, o))).toBeUndefined();
      await endSending(mom);
    }
  });

  it('CARE-R15: 이모지 17자·공백만 거부', async () => {
    const { mom, kid, gid } = await setup();
    expect(await pgErrorCode(send(mom, gid, kid, { emoji: 'a'.repeat(17) }))).toBe('23514');
    expect(await pgErrorCode(send(mom, gid, kid, { emoji: 'a'.repeat(16) }))).toBeUndefined();
    // RPC는 공백만인 이모지를 null로 바꾸므로 제약은 직접 넣어 확인한다
    const direct = db.admin.query(
      `insert into public.care_reminders (group_id, sender_id, receiver_id, message, emoji, repeat_interval_min, max_repeats)
       values ($1, $2, $3, '약 드세요', '  ', 10, 3)`,
      [gid, mom, kid],
    );
    expect(await pgErrorCode(direct)).toBe('23514');
  });
});

describe('RLS와 권한', () => {
  it('CARE-R7: 같은 그룹 제3자와 그룹 밖 사용자는 care_reminders 0행', async () => {
    const { mom, kid, other, outsider, gid } = await setup();
    await send(mom, gid, kid);
    for (const uid of [other, outsider]) {
      await db.as(uid, async (q) => {
        expect((await q.query('select 1 from public.care_reminders')).rows).toHaveLength(0);
      });
    }
    for (const uid of [mom, kid]) {
      await db.as(uid, async (q) => {
        expect((await q.query('select 1 from public.care_reminders')).rows).toHaveLength(1);
      });
    }
  });

  it('CARE-R7: 보호자·받는 사람도 care_reminders·care_stops를 직접 insert·update·delete할 수 없음', async () => {
    const { mom, kid, gid } = await setup();
    const { reminder_id: id } = await send(mom, gid, kid);
    await db.admin.query(`insert into public.care_stops (group_id, receiver_id, sender_id) values ($1, $2, $3)`, [
      gid,
      kid,
      mom,
    ]);
    const attempts: ((q: Queryable) => Promise<unknown>)[] = [
      (q) =>
        q.query(
          `insert into public.care_reminders (group_id, sender_id, receiver_id, message, repeat_interval_min, max_repeats)
           values ($1, $2, $3, '약 드세요', 10, 3)`,
          [gid, mom, kid],
        ),
      (q) => q.query(`update public.care_reminders set status = 'acknowledged' where id = $1`, [id]),
      (q) => q.query(`delete from public.care_reminders where id = $1`, [id]),
      (q) =>
        q.query(`insert into public.care_stops (group_id, receiver_id, sender_id) values ($1, $2, $3)`, [
          gid,
          mom,
          kid,
        ]),
      (q) => q.query(`update public.care_stops set created_at = now() where group_id = $1`, [gid]),
      (q) => q.query(`delete from public.care_stops where group_id = $1`, [gid]),
    ];
    for (const uid of [mom, kid]) {
      for (const run of attempts) {
        expect(await pgErrorCode(db.as(uid, run))).toBe('42501');
      }
    }
    const r = await db.admin.query(`select status from public.care_reminders where id = $1`, [id]);
    expect(r.rows[0]).toEqual({ status: 'sending' });
    const s = await db.admin.query(`select 1 from public.care_stops where group_id = $1`, [gid]);
    expect(s.rows).toHaveLength(1);
  });

  it('CARE-R7: anon·authenticated는 care_notify·care_push_round·is_active_member·care_blocked·care_receiver_unreachable을 실행할 수 없음', async () => {
    const { mom, kid, gid } = await setup();
    const { reminder_id: id } = await send(mom, gid, kid);
    const calls = [
      `select public.care_notify('${gid}', '${mom}', '${kid}', 'acknowledged', '${id}')`,
      `select public.care_push_round('${id}')`,
      `select public.is_active_member('${gid}', '${kid}')`,
      `select public.care_blocked('${kid}', '${mom}')`,
      `select public.care_receiver_unreachable('${kid}')`,
    ];
    for (const sql of calls) {
      for (const uid of [mom, kid, null]) {
        expect(await pgErrorCode(db.as(uid, (q) => q.query(sql)))).toBe('42501');
      }
    }
  });

  it('CARE-R7: 다시 만든 claim_push_batch는 anon·authenticated가 실행할 수 없음', async () => {
    const { mom } = await setup();
    for (const uid of [mom, null]) {
      expect(await pgErrorCode(db.as(uid, (q) => q.query('select * from public.claim_push_batch()')))).toBe('42501');
    }
    // service_role(send-push)은 그대로 부를 수 있다
    expect(await pgErrorCode(db.asService((q) => q.query('select 1 from public.claim_push_batch() limit 0')))).toBe(
      undefined,
    );
  });

  it('CARE-R1: anon은 send_care를 실행할 수 없음', async () => {
    const { kid, gid } = await setup();
    const sql = `select * from public.send_care('${gid}', '${kid}', '약 드세요', null, 10, 3)`;
    expect(await pgErrorCode(db.as(null, (q) => q.query(sql)))).toBe('42501');
    expect(await db.outbox({ userId: kid })).toHaveLength(0);
  });
});

describe('보호자 통보 문구', () => {
  it('CARE-R4/R5/R9: care_notify는 보호자에게 종류별 문구로 1행씩 넣음', async () => {
    const { mom, kid, gid } = await setup();
    const { reminder_id: id } = await send(mom, gid, kid, { message: '약 드세요' });
    const cases: [string, string | null, string, Record<string, unknown>][] = [
      ['acknowledged', id, "다은님이 '약 드세요'를 확인했어요", { kind: 'care_status', groupId: gid, reminderId: id }],
      ['missed', id, "다은님이 '약 드세요'를 확인하지 않았어요", { kind: 'care_status', groupId: gid, reminderId: id }],
      ['stopped', null, '다은님이 챙겨주기를 그만 받기로 했어요', { kind: 'care_status', groupId: gid }],
    ];
    for (const [ev, rid] of cases) {
      await db.admin.query(`select public.care_notify($1, $2, $3, $4, $5)`, [gid, mom, kid, ev, rid]);
    }
    const rows = (await db.outbox({ userId: mom })).filter((r) => r.kind === 'care_status');
    expect(rows).toHaveLength(cases.length);
    cases.forEach(([, , body, data], i) => {
      expect(rows[i]).toMatchObject({ group_id: gid, title: '챙겨주기', body });
      expect(rows[i]!.data).toEqual(data);
    });
    // 받는 사람에게는 통보가 가지 않는다(첫 회차 1행만)
    expect(await db.outbox({ userId: kid })).toHaveLength(1);
  });
});

describe('받지 못할 수 있음', () => {
  it('CARE-R13: 토큰 없는 받는 사람에게 보내면 may_not_receive true, 토큰이 있고 최근 접속이면 false', async () => {
    await db.setNow(NOW);
    const { mom, kid, gid } = await setup();
    expect((await send(mom, gid, kid)).may_not_receive).toBe(true);
    await endSending(mom);
    await db.admin.query(`insert into public.push_tokens (token, user_id, platform) values ($1, $2, 'ios')`, [
      `ExpoPushToken[${kid}]`,
      kid,
    ]);
    await db.admin.query(`update public.profiles set last_seen_at = $2 where id = $1`, [kid, NOW]);
    expect((await send(mom, gid, kid)).may_not_receive).toBe(false);
    await db.setNow(null);
  });
});

describe('동시 실행 줄 세우기', () => {
  const fnSrc = async (sig: string) =>
    (
      await db.admin.query<{ src: string }>(`select pg_get_functiondef($1::regprocedure) as src`, [sig])
    ).rows[0]!.src.replace(/--[^\n]*/g, '').toLowerCase();

  // PGlite는 연결이 하나라 진짜 동시 실행을 재현할 수 없어 함수 소스로 확인한다(코드 리뷰 2026-11-25).
  it('CARE-R9/R14: send_care는 그만 받기와 같은 키로 잠그고 두 멤버 행을 for share로 잠근 뒤 검사함', async () => {
    const send = await fnSrc('public.send_care(uuid, uuid, text, text, int, int)');
    const stop = await fnSrc('public.stop_care_from(uuid, uuid)');
    for (const src of [send, stop]) {
      expect(src).toContain('pg_advisory_xact_lock');
      expect(src).toContain("hashtextextended('care:' || p_group_id::text || ':'");
    }
    // 보내기: 키 순서는 (그룹, 받는 사람, 보호자=호출자), 그만 받기: (그룹, 호출자=받는 사람, 보호자)
    expect(send).toContain("p_receiver_id::text || ':' || v_uid::text");
    expect(stop).toContain("v_uid::text || ':' || p_sender_id::text");
    // 잠금 → 멤버 행 for share → 멤버·그만 받기 검사 → insert 순서
    const lock = send.indexOf('pg_advisory_xact_lock');
    const share = send.indexOf('for share');
    const member = send.indexOf('is_active_member(p_group_id, p_receiver_id)');
    const stops = send.indexOf('from public.care_stops');
    const insert = send.indexOf('insert into public.care_reminders');
    expect(lock).toBeGreaterThan(-1);
    expect(share).toBeGreaterThan(lock);
    expect(member).toBeGreaterThan(share);
    expect(stops).toBeGreaterThan(member);
    expect(insert).toBeGreaterThan(stops);
  });

  it('CARE-R4: care_notify에 없는 챙겨주기 id를 주면 이벤트 이름이 아니라 없는 id로 실패함', async () => {
    const { mom, kid, gid } = await setup();
    await expect(
      db.admin.query(`select public.care_notify($1, $2, $3, 'acknowledged', gen_random_uuid())`, [gid, mom, kid]),
    ).rejects.toThrow(/care_notify: reminder .* not found/);
  });
});

/**
 * 챙겨주기 인스턴스 생성과 수락·거절·그만 받기·수정 반영(07-care, Task 2). CARE-R1, R6, R8~R10
 * 시각은 setNow로 고정한다. 2026-11-24는 화요일이다.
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
const TUE_10 = '2026-11-24T01:00:00Z'; // 화 10:00 KST
const SUN_2330 = '2026-11-22T14:30:00Z'; // 일 23:30 KST
const MON_00 = '2026-11-22T15:00:00Z'; // 월 00:00 KST

type Opts = { days?: number[]; times?: string[]; interval?: number; repeats?: number; message?: string };

async function create(sender: string, receiver: string, gid: string, o: Opts = {}): Promise<string> {
  return db.as(sender, async (q) => {
    const r = await q.query<{ id: string }>(
      `insert into public.care_reminders (group_id, sender_id, receiver_id, days, times, repeat_interval_min, max_repeats, message)
       values ($1, $2, $3, $4::smallint[], $5::time[], $6, $7, $8) returning id::text`,
      [
        gid,
        sender,
        receiver,
        o.days ?? [1, 2, 3, 4, 5, 6, 7],
        o.times ?? ['09:00'],
        o.interval ?? 5,
        o.repeats ?? 3,
        o.message ?? '약 먹었니',
      ],
    );
    return r.rows[0]!.id;
  });
}

async function setup() {
  const mom = await onboarded('엄마');
  const kid = await onboarded('다은');
  const other = await onboarded('이모');
  const gid = await db.seedGroup(mom, [kid, other]);
  return { mom, kid, other, gid };
}

const respond = (uid: string, id: string, accept: boolean) =>
  db.as(uid, (q) => q.query(`select public.respond_care_request($1, $2)`, [id, accept]));

/** 인스턴스를 KST 'MM-DD HH24:MI'(+상태)로 돌려준다(시각 순). status를 주면 그 상태만, 상태 표기 없이 */
async function insts(id: string, status?: string) {
  const r = await db.admin.query<{ at: string; status: string }>(
    `select to_char(scheduled_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') as at, status
     from public.care_reminder_instances where reminder_id = $1 and ($2::text is null or status = $2)
     order by scheduled_at`,
    [id, status ?? null],
  );
  return r.rows.map((x) => (status ? x.at : `${x.at} ${x.status}`));
}

const statusOf = async (id: string) =>
  (await db.admin.query<{ status: string }>(`select status from public.care_reminders where id = $1`, [id])).rows[0]!
    .status;

/** 화 21:00 인스턴스를 발송 중(sent_count 1)으로 만든다 */
const markSending = (id: string) =>
  db.admin.query(
    `update public.care_reminder_instances set status = 'sending', sent_count = 1
     where reminder_id = $1 and to_char(scheduled_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') = '11-24 21:00'`,
    [id],
  );

describe('수락·거절', () => {
  it('CARE-R8: 수락하면 active, 오늘 남은 시각과 내일 인스턴스 생성, accepted 이벤트(recipient = 보호자)', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { times: ['09:00', '21:00'] });
    await respond(kid, id, true);
    expect(await statusOf(id)).toBe('active');
    const row = await db.admin.query<{ responded: boolean }>(
      `select responded_at = public.app_now() as responded from public.care_reminders where id = $1`,
      [id],
    );
    expect(row.rows[0]!.responded).toBe(true);
    expect(await insts(id)).toEqual(['11-24 21:00 pending', '11-25 09:00 pending', '11-25 21:00 pending']);
    const out = (await db.outbox({ userId: mom })).filter((r) => r.kind === 'care_status');
    expect(out).toHaveLength(1);
    expect(out[0]!.body).toBe("다은님이 '약 먹었니' 알림을 수락했어요");
  });

  it('CARE-R8: 거절하면 declined, 인스턴스 0개, declined 이벤트', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await respond(kid, id, false);
    expect(await statusOf(id)).toBe('declined');
    expect(await insts(id)).toEqual([]);
    const out = (await db.outbox({ userId: mom })).filter((r) => r.kind === 'care_status');
    expect(out.map((r) => r.body)).toEqual(["다은님이 '약 먹었니' 알림을 거절했어요"]);
  });

  it('CARE-R8: 수락 여부가 null이면 거부하고 pending 유지, 통보 없음', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    expect(await pgErrorCode(db.as(kid, (q) => q.query(`select public.respond_care_request($1, null)`, [id])))).toBe(
      '22004',
    );
    expect(await statusOf(id)).toBe('pending');
    expect(await db.outbox({ userId: mom })).toHaveLength(0);
  });

  it('CARE-R8: 보호자가 respond_care_request를 부르면 care_not_receiver', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await expectPgError(respond(mom, id, true), 'care_not_receiver');
  });

  it('CARE-R8: active에서 다시 부르면 care_not_pending', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await respond(kid, id, true);
    await expectPgError(respond(kid, id, true), 'care_not_pending');
    await expectPgError(respond(kid, id, false), 'care_not_pending');
  });

  it('CARE-R8: 없는 알림·제3자는 care_not_found', async () => {
    const { mom, kid, other, gid } = await setup();
    const id = await create(mom, kid, gid);
    await expectPgError(respond(other, id, true), 'care_not_found');
    await expectPgError(respond(kid, '00000000-0000-0000-0000-000000000000', true), 'care_not_found');
  });

  it('CARE-R8: 로그인하지 않은(anon) 호출은 실행 권한 없음 42501', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    expect(await pgErrorCode(db.as(null, (q) => q.query(`select public.respond_care_request($1, true)`, [id])))).toBe(
      '42501',
    );
  });
});

describe('그만 받기', () => {
  const stop = (uid: string, id: string) => db.as(uid, (q) => q.query(`select public.stop_care_reminder($1)`, [id]));

  it('CARE-R9: 그만 받기 → stopped_by_receiver, 남은 인스턴스 canceled, stopped 이벤트', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { times: ['09:00', '21:00'] });
    await respond(kid, id, true);
    await markSending(id);
    await stop(kid, id);
    expect(await statusOf(id)).toBe('stopped_by_receiver');
    expect(await insts(id, 'canceled')).toHaveLength(3);
    const out = (await db.outbox({ userId: mom })).filter((r) => r.kind === 'care_status');
    expect(out.map((r) => r.body)).toEqual([
      "다은님이 '약 먹었니' 알림을 수락했어요",
      "다은님이 '약 먹었니' 알림을 그만 받기로 했어요",
    ]);
  });

  it('CARE-R9: 보호자는 그만 받기 불가', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await respond(kid, id, true);
    await expectPgError(stop(mom, id), 'care_not_receiver');
  });

  it('CARE-R9: pending에서 그만 받기는 care_not_active', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await expectPgError(stop(kid, id), 'care_not_active');
  });
});

describe('생성(KST 달력)', () => {
  const generate = (id: string, from: string, to: string) =>
    db.admin.query<{ n: number }>(`select public.care_generate_instances($1, $2, $3) as n`, [id, from, to]);

  it('CARE-R10: days [1,3,5], times 3개로 일주일 생성하면 9개', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { days: [1, 3, 5], times: ['08:00', '12:00', '20:00'] });
    const r = await generate(id, MON_00, '2026-11-29T15:00:00Z');
    expect(r.rows[0]!.n).toBe(9);
    expect(await insts(id, 'pending')).toHaveLength(9);
  });

  it('CARE-R10: 월 08:00 KST 인스턴스는 UTC 일요일 23:00', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { days: [1], times: ['08:00'] });
    await generate(id, MON_00, '2026-11-29T15:00:00Z');
    const r = await db.admin.query<{ s: string }>(
      `select to_char(scheduled_at at time zone 'UTC', 'Dy HH24:MI') as s from public.care_reminder_instances where reminder_id = $1`,
      [id],
    );
    expect(r.rows.map((x) => x.s)).toEqual(['Sun 23:00']);
  });

  it('CARE-R10: 일 23:30 KST 수락 시 월 00:10 인스턴스 생성', async () => {
    await db.setNow(SUN_2330);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { days: [1], times: ['00:10'] });
    await respond(kid, id, true);
    expect(await insts(id, 'pending')).toEqual(['11-23 00:10']);
  });

  it('CARE-R10: care_generate_tomorrow 두 번 불러도 개수 같음', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { times: ['09:00', '21:00'] });
    await respond(kid, id, true);
    // 수락으로 화 21:00, 수 09:00·21:00이 생겼다. 내일(KST 수요일) 기준 생성은 다음 날(목)을 채운다.
    await db.setNow('2026-11-24T15:30:00Z'); // 수 00:30 KST
    const first = await db.admin.query<{ n: number }>(`select public.care_generate_tomorrow() as n`);
    expect(first.rows[0]!.n).toBeGreaterThanOrEqual(2); // 앞선 테스트의 알림도 함께 채워진다
    expect(await insts(id)).toHaveLength(5);
    const second = await db.admin.query<{ n: number }>(`select public.care_generate_tomorrow() as n`);
    expect(second.rows[0]!.n).toBe(0);
    expect(await insts(id)).toHaveLength(5);
    expect((await insts(id)).slice(-2)).toEqual(['11-26 09:00 pending', '11-26 21:00 pending']);
  });

  it('CARE-R10: 하루 생성을 한 번 건너뛰어도 다음 실행이 오늘 남은 시각과 내일을 만든다', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { times: ['09:00', '21:00'] });
    await respond(kid, id, true); // 화 21:00, 수 09:00·21:00
    // 수 12:00 실행이 빠졌다. 목 12:00 KST에 실행한다.
    await db.setNow('2026-11-26T03:00:00Z'); // 목 12:00 KST
    await db.admin.query(`select public.care_generate_tomorrow()`);
    expect((await insts(id)).slice(-3)).toEqual(['11-26 21:00 pending', '11-27 09:00 pending', '11-27 21:00 pending']);
    expect(await insts(id)).not.toContain('11-26 09:00 pending'); // 지난 시각은 만들지 않는다
  });

  it('CARE-R10: care_generate_tomorrow는 pending·꺼진 알림을 건너뜀', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, other, gid } = await setup();
    const pending = await create(mom, kid, gid);
    const off = await create(mom, other, gid);
    await respond(other, off, true);
    await db.as(mom, (q) => q.query(`update public.care_reminders set enabled = false where id = $1`, [off]));
    await db.admin.query(`delete from public.care_reminder_instances where reminder_id = $1`, [off]);
    await db.admin.query(`select public.care_generate_tomorrow()`);
    expect(await insts(pending)).toEqual([]);
    expect(await insts(off)).toEqual([]);
  });

  it('CARE-R10: care_generate_tomorrow는 일반 사용자가 실행할 수 없다', async () => {
    const { mom } = await setup();
    expect(await pgErrorCode(db.as(mom, (q) => q.query(`select public.care_generate_tomorrow()`)))).toBe('42501');
  });
});

describe('수정 반영', () => {
  const upd = (uid: string, id: string, set: string) =>
    db.as(uid, (q) => q.query(`update public.care_reminders set ${set} where id = $1`, [id]));

  async function active() {
    await db.setNow(TUE_10);
    const s = await setup();
    const id = await create(s.mom, s.kid, s.gid, { times: ['09:00', '21:00'] });
    await respond(s.kid, id, true);
    return { ...s, id };
  }

  it('CARE-R6: 끄면 pending·sending 인스턴스 canceled', async () => {
    const { mom, id } = await active();
    await markSending(id);
    await upd(mom, id, 'enabled = false');
    expect(await insts(id, 'canceled')).toHaveLength(3);
    expect(await insts(id, 'pending')).toHaveLength(0);
  });

  it('CARE-R6: 시각 수정 시 sending 인스턴스는 유지되고 sent_count 0인 것만 다시 생성', async () => {
    const { mom, id } = await active();
    await markSending(id);
    await upd(mom, id, `times = array['08:00', '22:00']::time[]`);
    expect(await insts(id)).toEqual([
      '11-24 21:00 sending',
      '11-24 22:00 pending',
      '11-25 08:00 pending',
      '11-25 22:00 pending',
    ]);
  });

  it('CARE-R6: 다시 켜면 지금 이후 인스턴스 생성', async () => {
    const { mom, id } = await active();
    await upd(mom, id, 'enabled = false');
    expect(await insts(id, 'pending')).toEqual([]);
    await upd(mom, id, 'enabled = true');
    expect(await insts(id, 'pending')).toEqual(['11-24 21:00', '11-25 09:00', '11-25 21:00']);
  });

  it('CARE-R6: 시각 수정 시 sent_count>0인 canceled 인스턴스는 남음', async () => {
    const { mom, id } = await active();
    await markSending(id);
    await upd(mom, id, 'enabled = false');
    await upd(mom, id, `times = array['08:00', '21:00']::time[]`);
    await upd(mom, id, 'enabled = true');
    const c = await db.admin.query(
      `select 1 from public.care_reminder_instances where reminder_id = $1 and status = 'canceled' and sent_count = 1`,
      [id],
    );
    expect(c.rows).toHaveLength(1);
  });

  it('CARE-R6: 문구·간격만 고치면 인스턴스는 그대로', async () => {
    const { mom, id } = await active();
    await upd(mom, id, `message = '물 마셨니', repeat_interval_min = 10`);
    expect(await insts(id, 'pending')).toHaveLength(3);
  });

  it('CARE-R1: pending 상태에서 시각을 고쳐도 인스턴스 0개', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await upd(mom, id, `times = array['10:30']::time[]`);
    await upd(mom, id, 'enabled = false');
    await upd(mom, id, 'enabled = true');
    expect(await insts(id)).toEqual([]);
  });

  it('CARE-R6: app.care_rpc 플래그는 RPC가 끝나면 꺼져 있다', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await db.as(kid, async (q) => {
      await q.query(`select public.respond_care_request($1, true)`, [id]);
      const r = await q.query<{ v: string }>(`select current_setting('app.care_rpc', true) as v`);
      expect(r.rows[0]!.v).toBe('off');
    });
  });

  it('CARE-R6/R8/R9: 수락·그만 받기·받는 사람 바꾸기는 app.care_rpc를 들어올 때 값으로 되돌린다', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, other, gid } = await setup();
    const a = await create(mom, kid, gid);
    const b = await create(mom, kid, gid);
    const flagAfter = (uid: string, sql: string, args: unknown[]) =>
      db.as(uid, async (q) => {
        await q.query(`select set_config('app.care_rpc', 'x', true)`);
        await q.query(sql, args);
        return (await q.query<{ v: string }>(`select current_setting('app.care_rpc', true) as v`)).rows[0]!.v;
      });
    expect(await flagAfter(kid, `select public.respond_care_request($1, true)`, [a])).toBe('x');
    expect(await flagAfter(kid, `select public.stop_care_reminder($1)`, [a])).toBe('x');
    expect(await flagAfter(mom, `select public.change_care_receiver($1, $2)`, [b, other])).toBe('x');
  });
});

describe('받는 사람 바꾸기', () => {
  it('CARE-R6: 받는 사람 바꾸기 → 기존 ended, 새 알림 pending, 새 받는 사람에게 request 이벤트', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, other, gid } = await setup();
    const id = await create(mom, kid, gid, { times: ['21:00'], message: '문 잠갔니', interval: 7, repeats: 4 });
    await respond(kid, id, true);
    const nid = await db.as(mom, async (q) => {
      const r = await q.query<{ id: string }>(`select public.change_care_receiver($1, $2)::text as id`, [id, other]);
      return r.rows[0]!.id;
    });
    expect(nid).not.toBe(id);
    expect(await statusOf(id)).toBe('ended');
    expect(await insts(id, 'pending')).toEqual([]);
    expect(await insts(id, 'canceled')).toHaveLength(2);
    const n = await db.admin.query(`select * from public.care_reminders where id = $1`, [nid]);
    expect(n.rows[0]).toMatchObject({
      status: 'pending',
      sender_id: mom,
      receiver_id: other,
      group_id: gid,
      message: '문 잠갔니',
      repeat_interval_min: 7,
      max_repeats: 4,
    });
    expect(await insts(nid)).toEqual([]);
    const out = (await db.outbox({ userId: other })).filter((r) => r.kind === 'care_request');
    expect(out).toHaveLength(1);
    expect(out[0]!.data).toMatchObject({ reminderId: nid });
  });

  it('CARE-R6: 끝난 알림의 받는 사람 바꾸기는 care_not_active', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, other, gid } = await setup();
    const declined = await create(mom, kid, gid);
    await respond(kid, declined, false);
    const stopped = await create(mom, kid, gid);
    await respond(kid, stopped, true);
    await db.as(kid, (q) => q.query(`select public.stop_care_reminder($1)`, [stopped]));
    const moved = await create(mom, kid, gid);
    await db.as(mom, (q) => q.query(`select public.change_care_receiver($1, $2)`, [moved, other]));
    for (const id of [declined, stopped, moved]) {
      await expectPgError(
        db.as(mom, (q) => q.query(`select public.change_care_receiver($1, $2)`, [id, other])),
        'care_not_active',
      );
    }
    expect(await statusOf(declined)).toBe('declined');
  });

  it('CARE-R6: 같은 받는 사람으로 바꾸면 아무것도 바뀌지 않음', async () => {
    await db.setNow(TUE_10);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await respond(kid, id, true);
    const before = (await db.outbox({ userId: kid })).length;
    const nid = await db.as(mom, async (q) => {
      const r = await q.query<{ id: string }>(`select public.change_care_receiver($1, $2)::text as id`, [id, kid]);
      return r.rows[0]!.id;
    });
    expect(nid).toBe(id);
    expect(await statusOf(id)).toBe('active');
    expect(await db.outbox({ userId: kid })).toHaveLength(before);
  });

  it('CARE-R6: 받는 사람이나 제3자가 부르면 care_not_found', async () => {
    const { mom, kid, other, gid } = await setup();
    const id = await create(mom, kid, gid);
    for (const uid of [kid, other]) {
      await expectPgError(
        db.as(uid, (q) => q.query(`select public.change_care_receiver($1, $2)`, [id, other])),
        'care_not_found',
      );
    }
  });
});

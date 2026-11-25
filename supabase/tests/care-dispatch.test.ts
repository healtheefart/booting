/**
 * 다시 알리기·미확인·받을 수 있는지 안내(07-care, Task 3, ADR-0022). CARE-R2~R5, R7, R13, SOC-R6
 * 시각은 setNow로 고정한다. DB는 파일 안에서 공유하므로 결과는 그 테스트에서 만든 사용자로만 거른다.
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

const T0 = Date.parse('2026-11-24T00:00:00.000Z');
/** T0에서 m분(소수 가능) 뒤 */
const plus = (m: number) => new Date(T0 + m * 60_000).toISOString();
const setMin = (m: number) => db.setNow(plus(m));

async function setup() {
  const mom = await onboarded('엄마');
  const kid = await onboarded('다은');
  const other = await onboarded('이모');
  const gid = await db.seedGroup(mom, [kid, other]);
  return { mom, kid, other, gid };
}

type Opts = { interval?: number; repeats?: number; message?: string };
async function send(sender: string, gid: string, receiver: string, o: Opts = {}): Promise<string> {
  return db.as(sender, async (q) => {
    const r = await q.query<{ id: string }>(
      `select reminder_id::text as id from public.send_care($1, $2, $3, null, $4, $5)`,
      [gid, receiver, o.message ?? '약 드세요', o.interval ?? 10, o.repeats ?? 3],
    );
    return r.rows[0]!.id;
  });
}

/** T0에 보낸 챙겨주기(받는 사람에게 (1/N)이 이미 나감) */
async function sentAtT0(o: Opts = {}) {
  await setMin(0);
  const s = await setup();
  const id = await send(s.mom, s.gid, s.kid, o);
  return { ...s, id };
}

const tick = () =>
  db.asService(
    async (q) => (await q.query<{ r: { sent: number; missed: number } }>(`select public.care_tick() as r`)).rows[0]!.r,
  );
const ack = (uid: string, id: string) => db.as(uid, (q) => q.query(`select public.acknowledge_reminder($1)`, [id]));

type Row = { status: string; sent_count: number };
const rowOf = async (id: string): Promise<Row> =>
  (await db.admin.query<Row>(`select status, sent_count from public.care_reminders where id = $1`, [id])).rows[0]!;

/** 받는 사람에게 간 care_reminder 본문 */
const reminderBodies = async (kid: string) =>
  (await db.outbox({ userId: kid })).filter((r) => r.kind === 'care_reminder').map((r) => r.body);
/** 보호자에게 간 care_status 본문 */
const statusBodies = async (mom: string) =>
  (await db.outbox({ userId: mom })).filter((r) => r.kind === 'care_status').map((r) => r.body);
const MISSED = "다은님이 '약 드세요'를 확인하지 않았어요";

const rawSrc = async (sig: string) =>
  (await db.admin.query<{ src: string }>(`select pg_get_functiondef($1::regprocedure) as src`, [sig])).rows[0]!.src;
/** 함수 소스(소문자, `--` 주석 제거). 주석 속 문자열로 소스 검사가 통과하지 않게 한다 */
const fnSrc = async (sig: string) => (await rawSrc(sig)).replace(/--[^\n]*/g, '').toLowerCase();

/** care_blocked를 잠깐 바꿔 끼우고 fn이 끝나면 원래 정의로 되돌린다(M5가 바꿀 자리) */
async function withBlocked(body: string, fn: () => Promise<void>) {
  const original = await rawSrc('public.care_blocked(uuid, uuid)');
  await db.admin.exec(`
    create or replace function public.care_blocked(p_receiver uuid, p_sender uuid)
    returns boolean language sql stable set search_path = '' as $$ ${body} $$;
  `);
  try {
    await fn();
  } finally {
    await db.admin.exec(original);
  }
}

describe('다시 알리기', () => {
  it("CARE-R3: 간격 10분이면 9분 뒤 0행, 10분 뒤 '(2/3)'", async () => {
    const { kid, id } = await sentAtT0({ interval: 10, repeats: 3 });
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)']);
    await setMin(9);
    await tick();
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)']);
    await setMin(10);
    await tick();
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)', '약 드세요 (2/3)']);
    expect(await rowOf(id)).toEqual({ status: 'sending', sent_count: 2 });
    const out = (await db.outbox({ userId: kid })).at(-1)!;
    expect(out.data).toEqual({ kind: 'care_reminder', reminderId: id });
  });

  it("CARE-R3: max_repeats 3이면 '(4/3)'은 나오지 않음", async () => {
    const { kid } = await sentAtT0({ interval: 10, repeats: 3 });
    for (const m of [10, 20, 30, 40, 50]) {
      await setMin(m);
      await tick();
    }
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)', '약 드세요 (2/3)', '약 드세요 (3/3)']);
  });

  it('CARE-R3: max_repeats 1이면 다시 알리지 않음', async () => {
    const { kid } = await sentAtT0({ interval: 1, repeats: 1 });
    for (const m of [1, 2, 10, 60]) {
      await setMin(m);
      await tick();
    }
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/1)']);
  });

  it('CARE-R3: 같은 시각 두 번 care_tick 해도 회차는 한 번만', async () => {
    const { kid, id } = await sentAtT0({ interval: 5, repeats: 3 });
    await setMin(5);
    await tick();
    await tick();
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)', '약 드세요 (2/3)']);
    expect((await rowOf(id)).sent_count).toBe(2);
  });

  it('CARE-R3: 다시 알리기는 for update skip locked로 잡고 outbox보다 sent_count를 먼저 올린다', async () => {
    const src = await fnSrc('public.care_dispatch_due(int)');
    expect(src).toMatch(/for update[^;]*skip locked/);
    const bumpAt = src.search(/sent_count\s*=\s*(\w+\.)?sent_count\s*\+\s*1/);
    expect(bumpAt).toBeGreaterThan(0);
    expect(src.indexOf('care_push_round')).toBeGreaterThan(bumpAt);
    // 차단은 대상 조건에 넣지 않는다(보안 검토)
    expect(src).not.toContain('care_blocked');
  });
});

describe('미확인', () => {
  it('CARE-R5: 3회 발송 후 간격이 지나면 missed와 missed 통보 1건, 다시 불러도 늘지 않음', async () => {
    const { mom, id } = await sentAtT0({ interval: 10, repeats: 3 });
    await setMin(10);
    await tick();
    await setMin(20);
    await tick();
    expect(await rowOf(id)).toEqual({ status: 'sending', sent_count: 3 });
    await setMin(30);
    await tick();
    expect(await rowOf(id)).toEqual({ status: 'missed', sent_count: 3 });
    expect(await statusBodies(mom)).toEqual([MISSED]);
    const notify = (await db.outbox({ userId: mom })).at(-1)!;
    expect(notify.data).toMatchObject({ kind: 'care_status', reminderId: id });
    await setMin(40);
    await tick();
    await tick();
    expect(await statusBodies(mom)).toEqual([MISSED]);
  });

  it('CARE-R5: 마지막 발송 직후(간격 전)에는 missed 아님', async () => {
    const { mom, id } = await sentAtT0({ interval: 10, repeats: 2 });
    await setMin(10);
    await tick();
    await setMin(19.9);
    await tick();
    expect(await rowOf(id)).toEqual({ status: 'sending', sent_count: 2 });
    expect(await statusBodies(mom)).toEqual([]);
    await setMin(20);
    await tick();
    expect((await rowOf(id)).status).toBe('missed');
  });

  it('CARE-R4/R5: acknowledged는 missed가 되지 않고 다시 알리지도 않음', async () => {
    const { mom, kid, id } = await sentAtT0({ interval: 10, repeats: 2 });
    await setMin(10);
    await tick();
    await ack(kid, id);
    for (const m of [20, 30, 60]) {
      await setMin(m);
      await tick();
    }
    expect(await rowOf(id)).toEqual({ status: 'acknowledged', sent_count: 2 });
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/2)', '약 드세요 (2/2)']);
    expect(await statusBodies(mom)).toEqual(["다은님이 '약 드세요'를 확인했어요"]);
  });

  it('CARE-R9/R14: canceled는 다시 알리지 않고 missed도 되지 않음', async () => {
    const { mom, kid, gid, id } = await sentAtT0({ interval: 10, repeats: 3 });
    await db.as(kid, (q) => q.query(`select public.stop_care_from($1, $2)`, [gid, mom]));
    for (const m of [10, 20, 30, 60]) {
      await setMin(m);
      await tick();
    }
    expect(await rowOf(id)).toEqual({ status: 'canceled', sent_count: 1 });
    expect(await reminderBodies(kid)).toEqual(['약 드세요 (1/3)']);
    expect(await statusBodies(mom)).toEqual(['다은님이 챙겨주기를 그만 받기로 했어요']);
  });

  it('CARE-R5: care_tick은 {sent, missed}를 돌려줌', async () => {
    await sentAtT0({ interval: 10, repeats: 1 });
    // 다른 테스트가 남긴 챙겨주기도 같은 DB에 있으므로 최소값만 본다
    await setMin(10);
    const r = await tick();
    expect(r).toEqual({ sent: expect.any(Number), missed: expect.any(Number) });
    expect(r.missed).toBeGreaterThanOrEqual(1);
  });
});

describe('차단 자리(SOC-R6)', () => {
  it('CARE-R2/SOC-R6: care_blocked가 true면 첫 알림과 다시 알리기가 모두 막힘', async () => {
    await setMin(0);
    const s = await setup();
    await withBlocked('select true', async () => {
      const id = await send(s.mom, s.gid, s.kid, { interval: 10, repeats: 3 });
      expect(await reminderBodies(s.kid)).toEqual([]);
      await setMin(10);
      await tick();
      expect(await reminderBodies(s.kid)).toEqual([]);
      expect((await rowOf(id)).sent_count).toBe(2);
    });
  });

  it('SOC-R6: care_blocked가 true여도 sent_count·missed 전이와 보호자 통보는 차단 없을 때와 같음', async () => {
    await setMin(0);
    const a = await setup();
    const b = await setup();
    // b의 받는 사람만 b의 보호자를 차단한 것처럼 바꿔 끼운다
    await withBlocked(`select p_receiver = '${b.kid}'::uuid and p_sender = '${b.mom}'::uuid`, async () => {
      const ida = await send(a.mom, a.gid, a.kid, { interval: 10, repeats: 3 });
      const idb = await send(b.mom, b.gid, b.kid, { interval: 10, repeats: 3 });
      for (const m of [10, 20]) {
        await setMin(m);
        await tick();
        expect(await rowOf(idb)).toEqual(await rowOf(ida));
      }
      await setMin(30);
      await tick();
      expect(await rowOf(ida)).toEqual({ status: 'missed', sent_count: 3 });
      expect(await rowOf(idb)).toEqual({ status: 'missed', sent_count: 3 });
      expect(await statusBodies(b.mom)).toEqual(await statusBodies(a.mom));
      expect(await statusBodies(b.mom)).toEqual([MISSED]);
      expect(await reminderBodies(b.kid)).toEqual([]);
      expect(await reminderBodies(a.kid)).toHaveLength(3);
    });
  });
});

describe('받을 수 있는지 안내', () => {
  const reachable = (uid: string, gid: string, receiver: string) =>
    db.as(uid, async (q) => {
      const r = await q.query<{ ok: boolean }>(`select public.care_receiver_reachable($1, $2) as ok`, [gid, receiver]);
      return r.rows[0]!.ok;
    });

  it('CARE-R13: care_receiver_reachable은 다른 그룹 사람에 대해 care_not_member', async () => {
    const { mom, gid } = await setup();
    const outsider = await onboarded('행인');
    await expectPgError(reachable(mom, gid, outsider), 'care_not_member');
  });

  it('CARE-R13: 나간 멤버가 care_receiver_reachable을 부르면 care_not_member', async () => {
    const { mom, kid, gid } = await setup();
    await db.admin.query(`update public.group_members set left_at = now() where group_id = $1 and user_id = $2`, [
      gid,
      mom,
    ]);
    await expectPgError(reachable(mom, gid, kid), 'care_not_member');
  });

  it('CARE-R13: last_seen_at 14일 1분 전이면 false, 13일이면 true', async () => {
    await setMin(0);
    const { mom, kid, gid } = await setup();
    await db.admin.query(`insert into public.push_tokens (token, user_id, platform) values ($1, $2, 'ios')`, [
      `ExpoPushToken[${kid}]`,
      kid,
    ]);
    const seen = (m: number) =>
      db.admin.query(`update public.profiles set last_seen_at = $2 where id = $1`, [kid, plus(m)]);
    await seen(-(14 * 24 * 60 + 1));
    expect(await reachable(mom, gid, kid)).toBe(false);
    await seen(-(13 * 24 * 60));
    expect(await reachable(mom, gid, kid)).toBe(true);
    // 토큰이 없으면 최근 접속이어도 false
    await db.admin.query(`delete from public.push_tokens where user_id = $1`, [kid]);
    expect(await reachable(mom, gid, kid)).toBe(false);
  });
});

describe('권한과 발송 연결', () => {
  it('CARE-R7: anon·authenticated는 care_tick·care_dispatch_due·care_mark_missed를 실행할 수 없음', async () => {
    const { mom } = await setup();
    for (const sql of [
      'select public.care_tick()',
      'select public.care_dispatch_due()',
      'select public.care_mark_missed()',
    ]) {
      for (const uid of [mom, null]) {
        expect(await pgErrorCode(db.as(uid, (q) => q.query(sql)))).toBe('42501');
      }
    }
  });

  it('CARE-R4: claim_push_batch가 care_reminder 행의 category_id를 돌려줌', async () => {
    const { kid, id } = await sentAtT0();
    const rows = await db.asService(
      async (q) =>
        (
          await q.query<{ user_id: string; category_id: string | null; thread_id: string | null; data: unknown }>(
            `select user_id::text, category_id, thread_id, data from public.claim_push_batch()`,
          )
        ).rows,
    );
    expect(rows.filter((r) => r.user_id === kid)).toEqual([
      { user_id: kid, category_id: 'care_reminder', thread_id: null, data: { kind: 'care_reminder', reminderId: id } },
    ]);
  });
});

describe('send-push 깨우기', () => {
  // kick_send_push를 호출 횟수만 세는 함수로 바꿔 끼운다. 끝나면 원래 정의로 되돌린다.
  let original = '';
  beforeAll(async () => {
    original = await rawSrc('public.kick_send_push()');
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

  it('CARE-R3: care_tick은 넣은 행이 있을 때 kick_send_push를 한 번만 부름', async () => {
    const a = await sentAtT0({ interval: 10, repeats: 3 });
    const b = await sentAtT0({ interval: 10, repeats: 3 });
    const c = await sentAtT0({ interval: 10, repeats: 1 });
    await setMin(10);
    const before = await kicks();
    await tick();
    for (const x of [a, b]) {
      expect(await reminderBodies(x.kid)).toEqual(['약 드세요 (1/3)', '약 드세요 (2/3)']);
    }
    expect(await statusBodies(c.mom)).toEqual([MISSED]);
    expect((await kicks()) - before).toBe(1);

    // 넣은 행이 없으면 깨우지 않는다(모든 챙겨주기보다 이른 시각)
    await db.setNow('2026-11-01T00:00:00.000Z');
    const before2 = await kicks();
    const rows = await outboxCount();
    await tick();
    expect(await outboxCount()).toBe(rows);
    expect((await kicks()) - before2).toBe(0);
  });

  it('CARE-R2: send_care의 첫 알림은 문 트리거가 send-push를 바로 한 번 깨움', async () => {
    await setMin(0);
    const s = await setup();
    const before = await kicks();
    await send(s.mom, s.gid, s.kid);
    expect((await kicks()) - before).toBe(1);
  });

  it('CARE-R3: care_tick이 끝나면 app.push_kick_defer는 들어올 때 값으로 돌아온다', async () => {
    await setMin(10);
    const v = await db.asService(async (q) => {
      await q.query(`select set_config('app.push_kick_defer', 'x', true)`);
      await q.query(`select public.care_tick()`);
      return (await q.query<{ v: string }>(`select current_setting('app.push_kick_defer', true) as v`)).rows[0]!.v;
    });
    expect(v).toBe('x');
  });
});

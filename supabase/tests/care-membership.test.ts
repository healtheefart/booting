/**
 * 그룹 나가기 멈춤과 목록 RPC(07-care, Task 4, ADR-0022). CARE-R7, R14, R15
 * 시각은 setNow로 고정한다.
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
const plus = (m: number) => new Date(T0 + m * 60_000).toISOString();
const setMin = (m: number) => db.setNow(plus(m));

async function setup() {
  const mom = await onboarded('엄마');
  const kid = await onboarded('다은');
  const other = await onboarded('이모');
  const gid = await db.seedGroup(mom, [kid, other]);
  return { mom, kid, other, gid };
}

async function send(
  sender: string,
  gid: string,
  receiver: string,
  o: { message?: string; emoji?: string | null } = {},
): Promise<string> {
  return db.as(sender, async (q) => {
    const r = await q.query<{ id: string }>(
      `select reminder_id::text as id from public.send_care($1, $2, $3, $4, 10, 3)`,
      [gid, receiver, o.message ?? '약 드세요', o.emoji ?? null],
    );
    return r.rows[0]!.id;
  });
}

const leave = (uid: string, gid: string) => db.as(uid, (q) => q.query('select public.leave_group($1)', [gid]));
const tick = () =>
  db.asService(
    async (q) => (await q.query<{ r: { sent: number; missed: number } }>(`select public.care_tick() as r`)).rows[0]!.r,
  );
const statusOf = async (id: string) =>
  (await db.admin.query<{ status: string }>(`select status from public.care_reminders where id = $1`, [id])).rows[0]!
    .status;
const outboxOf = async (uid: string) => (await db.outbox({ userId: uid })).length;

type ListRow = {
  reminder_id: string;
  role: string;
  sender_id: string;
  receiver_id: string;
  sender_nickname: string;
  receiver_nickname: string;
  message: string;
  emoji: string | null;
  repeat_interval_min: number;
  max_repeats: number;
  sent_count: number;
  status: string;
  created_at: string;
  acknowledged_at: string | null;
};
const list = (uid: string, gid: string, limit?: number) =>
  db.as(uid, async (q) => {
    const r = await q.query<ListRow>(
      limit === undefined
        ? `select reminder_id::text, role, sender_id::text, receiver_id::text, sender_nickname, receiver_nickname,
                  message, emoji, repeat_interval_min, max_repeats, sent_count, status, created_at::text,
                  acknowledged_at::text
           from public.care_list($1)`
        : `select reminder_id::text, role from public.care_list($1, $2)`,
      limit === undefined ? [gid] : [gid, limit],
    );
    return r.rows;
  });

describe('그룹 나가기 멈춤', () => {
  it('CARE-R14: 받는 사람이 나가면 sending은 canceled, 이후 care_tick 0행', async () => {
    await setMin(0);
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    const kidBefore = await outboxOf(kid);
    const momBefore = await outboxOf(mom);
    await leave(kid, gid);
    expect(await statusOf(id)).toBe('canceled');
    for (const m of [10, 20, 30, 60]) {
      await setMin(m);
      await tick();
    }
    expect(await statusOf(id)).toBe('canceled');
    expect(await outboxOf(kid)).toBe(kidBefore);
    expect(await outboxOf(mom)).toBe(momBefore); // 통보 없음, 미확인 통보도 없음
  });

  it('CARE-R14: 보호자가 나가도 같음', async () => {
    await setMin(0);
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    const kidBefore = await outboxOf(kid);
    await leave(mom, gid);
    expect(await statusOf(id)).toBe('canceled');
    for (const m of [10, 20, 30]) {
      await setMin(m);
      await tick();
    }
    expect(await outboxOf(kid)).toBe(kidBefore);
    expect((await db.outbox({ userId: mom })).filter((r) => r.kind === 'care_status')).toHaveLength(0);
  });

  it('CARE-R14: 다른 그룹의 같은 두 사람 챙겨주기는 그대로', async () => {
    await setMin(0);
    const { mom, kid, other, gid } = await setup();
    const gid2 = await db.seedGroup(mom, [kid, other], '친척');
    const inG1 = await send(mom, gid, kid);
    // 같은 보호자→받는 사람 쌍은 다시 알리는 중 1건뿐이라(CARE-R16) 다른 그룹에서는 나간 사람이 보낸 것과
    // 다른 보호자가 나간 사람에게 보낸 것으로 두 역할을 모두 본다
    const inG2 = await send(kid, gid2, mom);
    const toKidInG2 = await send(other, gid2, kid);
    const others = await send(other, gid, mom);
    await leave(kid, gid);
    expect(await statusOf(inG1)).toBe('canceled');
    expect(await statusOf(inG2)).toBe('sending');
    expect(await statusOf(toKidInG2)).toBe('sending');
    expect(await statusOf(others)).toBe('sending');
  });

  it('CARE-R14: group_members 행 delete에도 canceled', async () => {
    await setMin(0);
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    await db.admin.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [gid, kid]);
    expect(await statusOf(id)).toBe('canceled');
  });

  it('CARE-R14: 이미 확인·미확인인 것은 그대로', async () => {
    await setMin(0);
    const { mom, kid, gid } = await setup();
    const acked = await send(mom, gid, kid);
    await db.as(kid, (q) => q.query(`select public.acknowledge_reminder($1)`, [acked]));
    await setMin(10); // 같은 사람에게는 10분에 1번(CARE-R19)
    const missed = await send(mom, gid, kid);
    await db.admin.query(`update public.care_reminders set sent_count = max_repeats, status = 'missed' where id = $1`, [
      missed,
    ]);
    await leave(kid, gid);
    expect(await statusOf(acked)).toBe('acknowledged');
    expect(await statusOf(missed)).toBe('missed');
  });
});

describe('목록', () => {
  it('CARE-R7: care_list는 보낸 것·받은 것만, 제3자 것은 없음', async () => {
    await setMin(0);
    const { mom, kid, other, gid } = await setup();
    const sent = await send(mom, gid, kid);
    await setMin(1);
    const received = await send(kid, gid, mom);
    await setMin(2);
    await send(other, gid, kid); // mom과 상관없음
    const gid2 = await db.seedGroup(mom, [kid, other], '친척');
    await send(mom, gid2, other); // 다른 그룹
    const rows = await list(mom, gid);
    expect(rows.map((r) => [r.reminder_id, r.role])).toEqual([
      [received, 'received'],
      [sent, 'sent'],
    ]);
    // 제3자(같은 그룹 이모)는 자기 것만
    expect((await list(other, gid)).map((r) => r.role)).toEqual(['sent']);
  });

  it('CARE-R7: 그룹 밖 사람이 care_list를 부르면 care_not_member', async () => {
    const { mom, kid, gid } = await setup();
    await send(mom, gid, kid);
    const outsider = await onboarded('행인');
    await expectPgError(list(outsider, gid), 'care_not_member');
    // 나간 멤버도 같다
    await leave(kid, gid);
    await expectPgError(list(kid, gid), 'care_not_member');
  });

  it('CARE-R15: care_list가 이모지와 상태를 돌려주고 최근 것부터', async () => {
    await setMin(0);
    const { mom, kid, gid } = await setup();
    const first = await send(mom, gid, kid, { message: '약 드세요', emoji: '💊' });
    await setMin(5);
    // 앞 것을 확인해야 같은 받는 사람에게 다시 보낼 수 있다(CARE-R16), 그리고 10분이 지나야 한다(CARE-R19)
    await db.as(kid, (q) => q.query(`select public.acknowledge_reminder($1)`, [first]));
    await setMin(10);
    const second = await send(mom, gid, kid, { message: '물 드세요' });
    const rows = await list(mom, gid);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      reminder_id: second,
      role: 'sent',
      sender_id: mom,
      receiver_id: kid,
      sender_nickname: '엄마',
      receiver_nickname: '다은',
      message: '물 드세요',
      emoji: null,
      repeat_interval_min: 10,
      max_repeats: 3,
      sent_count: 1,
      status: 'sending',
      acknowledged_at: null,
    });
    expect(rows[1]).toMatchObject({ reminder_id: first, emoji: '💊', status: 'acknowledged' });
    expect(rows[1]!.acknowledged_at).not.toBeNull();
    // created_at::text는 같은 UTC 형식이라 문자열 순서가 시각 순서다
    expect(rows[0]!.created_at > rows[1]!.created_at).toBe(true);
  });

  it('CARE-R7: care_list의 p_limit은 1~100으로 자른다', async () => {
    await setMin(0);
    const { mom, kid, gid } = await setup();
    const first = await send(mom, gid, kid);
    await db.as(kid, (q) => q.query(`select public.acknowledge_reminder($1)`, [first]));
    await setMin(10); // 같은 사람에게는 10분에 1번(CARE-R19)
    await send(mom, gid, kid);
    expect(await list(mom, gid, 1)).toHaveLength(1);
    expect(await list(mom, gid, 0)).toHaveLength(1);
    expect(await list(mom, gid, 500)).toHaveLength(2);
  });
});

describe('권한', () => {
  it('CARE-R7: anon·authenticated는 end_care_for_member를 실행할 수 없음', async () => {
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    const sql = `select public.end_care_for_member('${gid}', '${kid}')`;
    for (const uid of [mom, kid, null]) {
      expect(await pgErrorCode(db.as(uid, (q) => q.query(sql)))).toBe('42501');
    }
    expect(await statusOf(id)).toBe('sending');
  });

  it('CARE-R7: anon은 care_list를 실행할 수 없음', async () => {
    const { gid } = await setup();
    expect(await pgErrorCode(db.as(null, (q) => q.query(`select * from public.care_list($1)`, [gid])))).toBe('42501');
  });
});

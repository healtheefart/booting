/**
 * 확인과 보호자별 그만 받기(07-care, Task 2, ADR-0021). CARE-R4, R9, R14
 * 시각은 setNow로 고정한다.
 */
import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';

let db: TestDb;
const NOW = '2026-11-24T00:00:00.000Z';
beforeAll(async () => {
  db = await createTestDb();
  await db.setNow(NOW);
});
afterAll(async () => {
  await db.setNow(null);
  await db.close();
});

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

async function setup() {
  const mom = await onboarded('엄마');
  const kid = await onboarded('다은');
  const other = await onboarded('이모');
  const outsider = await onboarded('행인');
  const gid = await db.seedGroup(mom, [kid, other]);
  return { mom, kid, other, outsider, gid };
}

async function send(sender: string, gid: string, receiver: string, message = '약 드세요'): Promise<string> {
  return db.as(sender, async (q) => {
    const r = await q.query<{ id: string }>(
      `select reminder_id::text as id from public.send_care($1, $2, $3, null, 10, 3)`,
      [gid, receiver, message],
    );
    return r.rows[0]!.id;
  });
}

const ack = (uid: string | null, id: string) =>
  db.as(uid, (q) => q.query(`select public.acknowledge_reminder($1)`, [id]));
const stopFrom = (uid: string | null, gid: string, sender: string) =>
  db.as(uid, (q) => q.query(`select public.stop_care_from($1, $2)`, [gid, sender]));

type Row = { status: string; acknowledged: boolean };
const rowOf = async (id: string): Promise<Row> =>
  (
    await db.admin.query<Row>(
      `select status, acknowledged_at is not null as acknowledged from public.care_reminders where id = $1`,
      [id],
    )
  ).rows[0]!;

/** 보호자에게 간 care_status 행 */
const statusRows = async (uid: string) => (await db.outbox({ userId: uid })).filter((r) => r.kind === 'care_status');

/** 회차를 다 쓰고 미확인이 된 상태로 만든다 */
const makeMissed = (id: string) =>
  db.admin.query(`update public.care_reminders set sent_count = max_repeats, status = 'missed' where id = $1`, [id]);

const leaveDirect = (gid: string, uid: string) =>
  db.admin.query(`update public.group_members set left_at = now() where group_id = $1 and user_id = $2`, [gid, uid]);

describe('확인', () => {
  it('CARE-R4: 받는 사람이 확인하면 acknowledged, 보호자에게 확인 통보 1건', async () => {
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    await ack(kid, id);
    const r = await db.admin.query(
      `select status, acknowledged_at = $2::timestamptz as at_now from public.care_reminders where id = $1`,
      [id, NOW],
    );
    expect(r.rows[0]).toEqual({ status: 'acknowledged', at_now: true });
    const rows = await statusRows(mom);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      group_id: gid,
      title: '챙겨주기',
      body: "다은님이 '약 드세요'를 확인했어요",
      data: { kind: 'care_status', groupId: gid, reminderId: id },
    });
    expect(await statusRows(kid)).toHaveLength(0);
  });

  it('CARE-R4: 두 번 확인해도 통보 1건', async () => {
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    await ack(kid, id);
    await ack(kid, id);
    expect(await statusRows(mom)).toHaveLength(1);
    expect(await rowOf(id)).toEqual({ status: 'acknowledged', acknowledged: true });
  });

  it('CARE-R4: 보호자는 care_not_receiver, 제3자는 care_not_found', async () => {
    const { mom, kid, other, outsider, gid } = await setup();
    const id = await send(mom, gid, kid);
    await expectPgError(ack(mom, id), 'care_not_receiver');
    await expectPgError(ack(other, id), 'care_not_found');
    await expectPgError(ack(outsider, id), 'care_not_found');
    await expectPgError(ack(kid, '00000000-0000-0000-0000-000000000000'), 'care_not_found');
    expect(await rowOf(id)).toEqual({ status: 'sending', acknowledged: false });
    expect(await statusRows(mom)).toHaveLength(0);
  });

  it('CARE-R4: missed 뒤 늦은 확인은 acknowledged로 바뀌고 보호자 통보 1건', async () => {
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    await makeMissed(id);
    await ack(kid, id);
    expect(await rowOf(id)).toEqual({ status: 'acknowledged', acknowledged: true });
    expect((await statusRows(mom)).map((r) => r.body)).toEqual(["다은님이 '약 드세요'를 확인했어요"]);
  });

  it('CARE-R4/R14: canceled 확인은 care_closed, 통보 없음', async () => {
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    await db.admin.query(`update public.care_reminders set status = 'canceled' where id = $1`, [id]);
    await expectPgError(ack(kid, id), 'care_closed');
    expect(await rowOf(id)).toEqual({ status: 'canceled', acknowledged: false });
    expect(await statusRows(mom)).toHaveLength(0);
  });

  it('CARE-R14: 한쪽이 나간 뒤 미확인 챙겨주기를 늦게 확인하면 care_closed, 통보 없음', async () => {
    // 보호자가 나간 경우
    const a = await setup();
    const id1 = await send(a.mom, a.gid, a.kid);
    await makeMissed(id1);
    await leaveDirect(a.gid, a.mom);
    await expectPgError(ack(a.kid, id1), 'care_closed');
    expect(await rowOf(id1)).toEqual({ status: 'missed', acknowledged: false });
    expect(await statusRows(a.mom)).toHaveLength(0);

    // 받는 사람이 나간 경우
    const b = await setup();
    const id2 = await send(b.mom, b.gid, b.kid);
    await makeMissed(id2);
    await leaveDirect(b.gid, b.kid);
    await expectPgError(ack(b.kid, id2), 'care_closed');
    expect(await rowOf(id2)).toEqual({ status: 'missed', acknowledged: false });
    expect(await statusRows(b.mom)).toHaveLength(0);
  });
});

describe('그만 받기', () => {
  it('CARE-R9: 그만 받으면 그 보호자의 sending은 canceled, 보호자 통보 1건', async () => {
    const { mom, kid, gid } = await setup();
    const id1 = await send(mom, gid, kid);
    const id2 = await send(mom, gid, kid, '물 드세요');
    const done = await send(mom, gid, kid, '식사하셨어요?');
    await ack(kid, done);
    const before = (await statusRows(mom)).length;

    await stopFrom(kid, gid, mom);

    expect((await rowOf(id1)).status).toBe('canceled');
    expect((await rowOf(id2)).status).toBe('canceled');
    expect((await rowOf(done)).status).toBe('acknowledged');
    const rows = (await statusRows(mom)).slice(before);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ group_id: gid, title: '챙겨주기', body: '다은님이 챙겨주기를 그만 받기로 했어요' });
    expect(rows[0]!.data).toEqual({ kind: 'care_status', groupId: gid });
    const stops = await db.admin.query(
      `select 1 from public.care_stops where group_id = $1 and receiver_id = $2 and sender_id = $3`,
      [gid, kid, mom],
    );
    expect(stops.rows).toHaveLength(1);
  });

  it('CARE-R9: 두 번 그만 받아도 통보 1건', async () => {
    const { mom, kid, gid } = await setup();
    await send(mom, gid, kid);
    await stopFrom(kid, gid, mom);
    await stopFrom(kid, gid, mom);
    expect((await statusRows(mom)).filter((r) => r.body.includes('그만 받기'))).toHaveLength(1);
  });

  it('CARE-R9: 다른 보호자와 다른 그룹의 챙겨주기는 그대로', async () => {
    const { mom, kid, other, gid } = await setup();
    const gid2 = await db.seedGroup(mom, [kid], '친척');
    const fromOther = await send(other, gid, kid);
    const otherGroup = await send(mom, gid2, kid);
    const toOther = await send(mom, gid, other);
    await stopFrom(kid, gid, mom);
    expect((await rowOf(fromOther)).status).toBe('sending');
    expect((await rowOf(otherGroup)).status).toBe('sending');
    expect((await rowOf(toOther)).status).toBe('sending');
  });

  it('CARE-R9: 그만 받기는 받는 사람만 자기 것을 볼 수 있음(보호자·제3자 care_stops 0행)', async () => {
    const { mom, kid, other, outsider, gid } = await setup();
    await stopFrom(kid, gid, mom);
    await db.as(kid, async (q) => {
      expect((await q.query(`select 1 from public.care_stops`)).rows).toHaveLength(1);
    });
    for (const uid of [mom, other, outsider]) {
      await db.as(uid, async (q) => {
        expect((await q.query(`select 1 from public.care_stops`)).rows).toHaveLength(0);
      });
    }
  });

  it('CARE-R9: 그룹 밖 사람이 그만 받기를 부르면 care_not_member', async () => {
    const { mom, outsider, gid } = await setup();
    await expectPgError(stopFrom(outsider, gid, mom), 'care_not_member');
    // 나간 멤버도 같다
    const b = await setup();
    await leaveDirect(b.gid, b.kid);
    await expectPgError(stopFrom(b.kid, b.gid, b.mom), 'care_not_member');
    expect(await statusRows(mom)).toHaveLength(0);
    expect(await statusRows(b.mom)).toHaveLength(0);
  });

  it('CARE-R9: 그룹 멤버가 아닌 사람을 그만 받으면 care_not_member, 통보 없음', async () => {
    const { mom, kid, outsider, gid } = await setup();
    await expectPgError(stopFrom(kid, gid, outsider), 'care_not_member');
    expect(await db.outbox({ userId: outsider })).toHaveLength(0);
    // 나간 보호자도 같다
    await leaveDirect(gid, mom);
    await expectPgError(stopFrom(kid, gid, mom), 'care_not_member');
    expect(await statusRows(mom)).toHaveLength(0);
    const stops = await db.admin.query(`select 1 from public.care_stops where group_id = $1`, [gid]);
    expect(stops.rows).toHaveLength(0);
  });

  it('CARE-R9: 자기 자신을 그만 받으면 care_self_receiver', async () => {
    const { kid, gid } = await setup();
    await expectPgError(stopFrom(kid, gid, kid), 'care_self_receiver');
  });
});

describe('권한', () => {
  it('CARE-R7: anon은 acknowledge_reminder·stop_care_from을 실행할 수 없음', async () => {
    const { mom, kid, gid } = await setup();
    const id = await send(mom, gid, kid);
    expect(await pgErrorCode(ack(null, id))).toBe('42501');
    expect(await pgErrorCode(stopFrom(null, gid, mom))).toBe('42501');
    expect(await rowOf(id)).toEqual({ status: 'sending', acknowledged: false });
  });
});

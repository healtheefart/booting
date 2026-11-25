/**
 * 그룹 나가기 시 챙겨주기 종료와 목록 RPC(07-care, Task 4). CARE-R2, R7, R13, R14
 * 시각은 setNow로 고정한다. 2026-11-24는 화요일이다.
 */
import { createTestDb, expectPgError, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.setNow(null);
  await db.close();
});

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

const at = (kstHms: string, day = '2026-11-24') => new Date(`${day}T${kstHms}+09:00`).toISOString();
const TUE_0850 = at('08:50:00');

async function create(sender: string, receiver: string, gid: string, message = '약 드세요'): Promise<string> {
  return db.as(sender, async (q) => {
    const r = await q.query<{ id: string }>(
      `insert into public.care_reminders (group_id, sender_id, receiver_id, days, times, repeat_interval_min, max_repeats, message)
       values ($1, $2, $3, array[1,2,3,4,5,6,7]::smallint[], array['09:00','21:00']::time[], 5, 3, $4) returning id::text`,
      [gid, sender, receiver, message],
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
const leave = (uid: string, gid: string) => db.as(uid, (q) => q.query('select public.leave_group($1)', [gid]));

/** 화 08:50에 만들고 수락한 active 알림(인스턴스 있음) */
async function active(sender: string, receiver: string, gid: string) {
  await db.setNow(TUE_0850);
  const id = await create(sender, receiver, gid);
  await respond(receiver, id, true);
  return id;
}

const statusOf = async (id: string) =>
  (await db.admin.query<{ status: string }>(`select status from public.care_reminders where id = $1`, [id])).rows[0]!
    .status;

const instStatuses = async (id: string) =>
  (
    await db.admin.query<{ status: string }>(
      `select distinct status from public.care_reminder_instances where reminder_id = $1 order by status`,
      [id],
    )
  ).rows.map((r) => r.status);

const careStatusCount = async (uid: string) =>
  (await db.outbox({ userId: uid })).filter((r) => r.kind === 'care_status').length;

describe('그룹 나가기 종료', () => {
  it('CARE-R14: 받는 사람이 leave_group 하면 그 그룹 알림 ended, 인스턴스 canceled', async () => {
    const { mom, kid, gid } = await setup();
    const id = await active(mom, kid, gid);
    expect(await instStatuses(id)).toEqual(['pending']);
    const before = await careStatusCount(mom);
    await leave(kid, gid);
    expect(await statusOf(id)).toBe('ended');
    expect(await instStatuses(id)).toEqual(['canceled']);
    expect(await careStatusCount(mom)).toBe(before); // 이벤트 없음
  });

  it('CARE-R14: 보호자가 나가도 같음', async () => {
    const { mom, kid, gid } = await setup();
    const id = await active(mom, kid, gid);
    await db.admin.query(
      `update public.care_reminder_instances set status = 'sending', sent_count = 1
       where id = (select id from public.care_reminder_instances where reminder_id = $1 order by scheduled_at limit 1)`,
      [id],
    );
    const before = await careStatusCount(mom);
    await leave(mom, gid);
    expect(await statusOf(id)).toBe('ended');
    expect(await instStatuses(id)).toEqual(['canceled']);
    expect(await careStatusCount(mom)).toBe(before);
  });

  it('CARE-R14: 다른 그룹의 같은 두 사람 알림은 그대로', async () => {
    const { mom, kid, gid } = await setup();
    const gid2 = await db.seedGroup(mom, [kid]);
    const a = await active(mom, kid, gid);
    const b = await create(mom, kid, gid2);
    await respond(kid, b, true);
    await leave(kid, gid);
    expect(await statusOf(a)).toBe('ended');
    expect(await statusOf(b)).toBe('active');
    expect(await instStatuses(b)).toEqual(['pending']);
  });

  it('CARE-R14: 같은 그룹의 제3자 알림은 그대로', async () => {
    const { mom, kid, other, gid } = await setup();
    const a = await active(mom, kid, gid);
    const c = await create(mom, other, gid);
    await leave(kid, gid);
    expect(await statusOf(a)).toBe('ended');
    expect(await statusOf(c)).toBe('pending');
  });

  it('CARE-R14: group_members 행 delete에도 ended', async () => {
    const { mom, kid, gid } = await setup();
    const id = await active(mom, kid, gid);
    await db.admin.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [gid, kid]);
    expect(await statusOf(id)).toBe('ended');
    expect(await instStatuses(id)).toEqual(['canceled']);
  });

  it('CARE-R14: 재입장해도 ended 유지', async () => {
    const { mom, kid, gid } = await setup();
    const id = await active(mom, kid, gid);
    await leave(kid, gid);
    // 실제 경로: 방장이 초대 코드를 만들고 나갔던 사람이 accept_invite로 다시 들어온다
    const code = await db.as(mom, async (q) => {
      const r = await q.query<{ code: string }>('select public.create_invite($1) as code', [gid]);
      return r.rows[0]!.code;
    });
    await db.as(kid, (q) => q.query('select public.accept_invite($1)', [code]));
    const m = await db.admin.query<{ left_at: string | null }>(
      `select left_at::text from public.group_members where group_id = $1 and user_id = $2`,
      [gid, kid],
    );
    expect(m.rows[0]!.left_at).toBeNull(); // 정말 다시 들어왔다
    expect(await statusOf(id)).toBe('ended');
    expect(await instStatuses(id)).toEqual(['canceled']);
  });

  it('CARE-R14: 알림이 있는 그룹을 지워도(cascade) 오류 없이 알림 행이 사라짐', async () => {
    const { mom, kid, gid } = await setup();
    const id = await active(mom, kid, gid);
    await db.admin.query(`delete from public.groups where id = $1`, [gid]);
    const r = await db.admin.query(`select 1 from public.care_reminders where id = $1`, [id]);
    expect(r.rows).toHaveLength(0);
    const i = await db.admin.query(`select 1 from public.care_reminder_instances where reminder_id = $1`, [id]);
    expect(i.rows).toHaveLength(0);
  });

  it('CARE-R14: 나간 뒤 care_mark_missed가 이벤트를 만들지 않음', async () => {
    const { mom, kid, gid } = await setup();
    const id = await active(mom, kid, gid);
    await db.admin.query(
      `update public.care_reminder_instances set status = 'sending', sent_count = 3, last_sent_at = $2
       where id = (select id from public.care_reminder_instances where reminder_id = $1 order by scheduled_at limit 1)`,
      [id, TUE_0850],
    );
    await leave(kid, gid);
    const before = await careStatusCount(mom);
    await db.setNow(at('12:00:00'));
    await db.admin.query(`select public.care_mark_missed()`);
    expect(await careStatusCount(mom)).toBe(before);
    expect(await instStatuses(id)).toEqual(['canceled']);
  });

  it('CARE-R14: pending 알림에서 받는 사람이 나가면 ended이고 이후 respond는 care_not_pending', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await leave(kid, gid);
    expect(await statusOf(id)).toBe('ended');
    await expectPgError(respond(kid, id, true), 'care_not_pending');
  });
});

type ListRow = {
  reminder_id: string;
  role: string;
  sender_nickname: string;
  receiver_nickname: string;
  status: string;
  may_not_receive: boolean | null;
  today: { instance_id: string; scheduled_at: string; sent_count: number; status: string }[];
};
const list = (uid: string, gid: string) =>
  db.as(uid, async (q) => (await q.query<ListRow>(`select * from public.care_list($1)`, [gid])).rows);

describe('care_list', () => {
  it('CARE-R7: care_list는 보낸 것·받은 것만, 제3자 알림은 없음', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, other, gid } = await setup();
    const sent = await create(mom, kid, gid, '보낸 것');
    const recv = await create(kid, mom, gid, '받은 것');
    const third = await create(other, kid, gid, '남의 것');
    const momRows = await list(mom, gid);
    expect(momRows.map((r) => [r.reminder_id, r.role])).toEqual(
      expect.arrayContaining([
        [sent, 'sent'],
        [recv, 'received'],
      ]),
    );
    expect(momRows).toHaveLength(2);
    expect(momRows.find((r) => r.reminder_id === sent)).toMatchObject({
      sender_nickname: '엄마',
      receiver_nickname: '다은',
    });
    expect((await list(kid, gid)).map((r) => r.reminder_id).sort()).toEqual([sent, recv, third].sort());
    expect(await list(await onboarded(), gid)).toEqual([]);
    expect((await list(other, gid)).map((r) => r.reminder_id)).toEqual([third]);
  });

  it('CARE-R7: 정렬은 active, pending, 나머지 순이고 같은 묶음에서는 최신 먼저', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, gid } = await setup();
    const declined = await create(mom, kid, gid, 'd');
    await respond(kid, declined, false);
    await db.setNow(at('08:51:00'));
    const pend1 = await create(mom, kid, gid, 'p1');
    await db.setNow(at('08:52:00'));
    const act = await create(mom, kid, gid, 'a');
    await respond(kid, act, true);
    await db.setNow(at('08:53:00'));
    const pend2 = await create(mom, kid, gid, 'p2');
    expect((await list(mom, gid)).map((r) => r.reminder_id)).toEqual([act, pend2, pend1, declined]);
  });

  it('CARE-R13: 토큰 없는 받는 사람이면 보낸 쪽 may_not_receive true, 받은 쪽 null', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    expect((await list(mom, gid))[0]).toMatchObject({ reminder_id: id, role: 'sent', may_not_receive: true });
    expect((await list(kid, gid))[0]).toMatchObject({ reminder_id: id, role: 'received', may_not_receive: null });
    await db.admin.query(`insert into public.push_tokens (token, user_id, platform) values ($1, $2, 'ios')`, [
      `ExpoPushToken[${kid}]`,
      kid,
    ]);
    await db.admin.query(`update public.profiles set last_seen_at = $2 where id = $1`, [kid, TUE_0850]);
    expect((await list(mom, gid))[0]!.may_not_receive).toBe(false);
  });

  it('CARE-R13: may_not_receive는 보낸 쪽의 pending·active 알림에만, 거절·그만 받기·종료는 null', async () => {
    await db.setNow(TUE_0850);
    const { mom, kid, other, gid } = await setup();
    const pending = await create(mom, kid, gid, 'p');
    const act = await create(mom, kid, gid, 'a');
    await respond(kid, act, true);
    const declined = await create(mom, kid, gid, 'd');
    await respond(kid, declined, false);
    const stopped = await create(mom, kid, gid, 's');
    await respond(kid, stopped, true);
    await db.as(kid, (q) => q.query(`select public.stop_care_reminder($1)`, [stopped]));
    const ended = await create(mom, kid, gid, 'e');
    await db.as(mom, (q) => q.query(`select public.change_care_receiver($1, $2)`, [ended, other]));
    const rows = await list(mom, gid);
    const mnr = (id: string) => rows.find((r) => r.reminder_id === id)!.may_not_receive;
    expect(mnr(pending)).toBe(true);
    expect(mnr(act)).toBe(true);
    expect(mnr(declined)).toBeNull();
    expect(mnr(stopped)).toBeNull();
    expect(mnr(ended)).toBeNull();
  });

  it('CARE-R2: care_list.today는 KST 오늘 인스턴스만', async () => {
    const { mom, kid, gid } = await setup();
    const id = await active(mom, kid, gid); // 화 09:00·21:00, 수 09:00·21:00
    const rows = await list(mom, gid);
    expect(rows[0]!.reminder_id).toBe(id);
    expect(rows[0]!.today).toHaveLength(2);
    expect(rows[0]!.today.map((t) => new Date(t.scheduled_at).toISOString())).toEqual([at('09:00:00'), at('21:00:00')]);
    expect(rows[0]!.today[0]).toMatchObject({ sent_count: 0, status: 'pending' });
    // 자정(KST)이 지나면 수요일 것만
    await db.setNow(at('00:30:00', '2026-11-25'));
    const next = await list(mom, gid);
    expect(next[0]!.today.map((t) => new Date(t.scheduled_at).toISOString())).toEqual([
      at('09:00:00', '2026-11-25'),
      at('21:00:00', '2026-11-25'),
    ]);
  });

  it('CARE-R7: 익명(anon)은 care_list를 실행할 수 없음', async () => {
    const { gid } = await setup();
    await expect(db.as(null, (q) => q.query(`select * from public.care_list($1)`, [gid]))).rejects.toThrow(
      /permission denied/,
    );
  });
});

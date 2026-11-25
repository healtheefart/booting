/**
 * 챙겨주기 테이블·제약·RLS와 만들기(07-care, Task 1). CARE-R1, R4~R9, R10~R12, R13
 */
import { createTestDb, expectPgError, pgErrorCode, type Queryable, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

type Opts = {
  days?: number[];
  times?: string[];
  interval?: number;
  repeats?: number;
  message?: string;
  senderId?: string;
};

/** sender 권한으로 챙겨주기를 만든다. 만든 id를 돌려준다 */
async function create(sender: string, receiver: string, gid: string, o: Opts = {}): Promise<string> {
  return db.as(sender, async (q) => {
    const r = await q.query<{ id: string }>(
      `insert into public.care_reminders (group_id, sender_id, receiver_id, days, times, repeat_interval_min, max_repeats, message)
       values ($1, $2, $3, $4::smallint[], $5::time[], $6, $7, $8) returning id::text`,
      [
        gid,
        o.senderId ?? sender,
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
  const outsider = await onboarded('행인');
  const gid = await db.seedGroup(mom, [kid, other]);
  return { mom, kid, other, outsider, gid };
}

describe('만들기', () => {
  it('CARE-R1: 같은 그룹 멤버에게 만들면 status pending, 인스턴스 0개, 받는 사람에게 care_request outbox 1행', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { message: '약 먹었니' });
    const row = await db.admin.query<{ status: string; enabled: boolean }>(
      `select status, enabled from public.care_reminders where id = $1`,
      [id],
    );
    expect(row.rows[0]).toEqual({ status: 'pending', enabled: true });
    const inst = await db.admin.query(`select 1 from public.care_reminder_instances where reminder_id = $1`, [id]);
    expect(inst.rows).toHaveLength(0);
    const out = await db.outbox({ userId: kid });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      kind: 'care_request',
      group_id: gid,
      title: '엄마님의 챙겨주기 요청',
      body: "'약 먹었니' 알림을 받을지 정해 주세요",
      data: { kind: 'care_request', reminderId: id },
    });
    expect(await db.outbox({ userId: mom })).toHaveLength(0);
  });

  it('CARE-R1: 다른 그룹 사람을 받는 사람으로 지정하면 care_not_member', async () => {
    const { mom, outsider, gid } = await setup();
    await expectPgError(create(mom, outsider, gid), 'care_not_member');
  });

  it('CARE-R1: 나간 멤버(left_at)를 지정하면 care_not_member', async () => {
    const { mom, kid, gid } = await setup();
    await db.admin.query(`update public.group_members set left_at = now() where group_id = $1 and user_id = $2`, [
      gid,
      kid,
    ]);
    await expectPgError(create(mom, kid, gid), 'care_not_member');
  });

  it('CARE-R1: 자기 자신은 care_self_receiver', async () => {
    const { mom, gid } = await setup();
    await expectPgError(create(mom, mom, gid), 'care_self_receiver');
  });

  it('CARE-R1: sender_id를 남으로 넣으면 거부', async () => {
    const { mom, kid, other, gid } = await setup();
    expect(await pgErrorCode(create(mom, other, gid, { senderId: kid }))).toBe('42501');
    await expectPgError(create(mom, other, gid, { senderId: kid }), 'care_sender_mismatch');
  });
});

describe('제약', () => {
  it('CARE-R11/R12: 문구 0자·51자, 간격 0·61, 횟수 0·11 거부, 문구 50자·간격 1·60·횟수 1·10 허용', async () => {
    const { mom, kid, gid } = await setup();
    const bad: Opts[] = [
      { message: '' },
      { message: '가'.repeat(51) },
      { interval: 0 },
      { interval: 61 },
      { repeats: 0 },
      { repeats: 11 },
    ];
    for (const o of bad) {
      expect(await pgErrorCode(create(mom, kid, gid, o))).toBe('23514');
    }
    const good: Opts[] = [
      { message: '가'.repeat(50) },
      { interval: 1 },
      { interval: 60 },
      { repeats: 1 },
      { repeats: 10 },
    ];
    for (const o of good) {
      expect(await pgErrorCode(create(mom, kid, gid, o))).toBeUndefined();
    }
  });

  it('CARE-R10: days 빈 배열·8 포함 거부, times 빈 배열 거부', async () => {
    const { mom, kid, gid } = await setup();
    const bad: Opts[] = [{ days: [] }, { days: [1, 8] }, { days: [0] }, { times: [] }];
    for (const o of bad) {
      expect(await pgErrorCode(create(mom, kid, gid, o))).toBe('23514');
    }
  });

  it('CARE-R10/R11: times의 24:00·빈 원소와 공백만 있는 문구 거부', async () => {
    const { mom, kid, gid } = await setup();
    const bad: Opts[] = [{ times: ['24:00'] }, { times: ['09:00', null as unknown as string] }, { message: '   ' }];
    for (const o of bad) {
      expect(await pgErrorCode(create(mom, kid, gid, o))).toBe('23514');
    }
  });

  it('CARE-R10: times 11개 거부, 10개 허용', async () => {
    const { mom, kid, gid } = await setup();
    const hours = (n: number) => Array.from({ length: n }, (_, i) => `${String(i + 8).padStart(2, '0')}:00`);
    expect(await pgErrorCode(create(mom, kid, gid, { times: hours(11) }))).toBe('23514');
    await expect(create(mom, kid, gid, { times: hours(10) })).resolves.toEqual(expect.any(String));
  });
});

describe('RLS', () => {
  it('CARE-R7: 같은 그룹 제3자와 그룹 밖 사용자는 care_reminders·care_reminder_instances 0행, 수정 0행', async () => {
    const { mom, kid, other, outsider, gid } = await setup();
    const id = await create(mom, kid, gid);
    await db.admin.query(`insert into public.care_reminder_instances (reminder_id, scheduled_at) values ($1, now())`, [
      id,
    ]);
    for (const uid of [other, outsider]) {
      await db.as(uid, async (q) => {
        expect((await q.query('select 1 from public.care_reminders')).rows).toHaveLength(0);
        expect((await q.query('select 1 from public.care_reminder_instances')).rows).toHaveLength(0);
        const u = await q.query(`update public.care_reminders set message = '해킹' where id = $1`, [id]);
        expect(u.affectedRows).toBe(0);
      });
    }
    await db.as(kid, async (q) => {
      expect((await q.query('select 1 from public.care_reminder_instances')).rows).toHaveLength(1);
    });
  });

  it('CARE-R7: 받는 사람은 select 가능하지만 update 0행', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await db.as(kid, async (q) => {
      expect((await q.query('select 1 from public.care_reminders')).rows).toHaveLength(1);
      const u = await q.query(`update public.care_reminders set message = '바꿈' where id = $1`, [id]);
      expect(u.affectedRows).toBe(0);
    });
    await db.as(mom, async (q) => {
      const u = await q.query(`update public.care_reminders set message = '바꿈' where id = $1`, [id]);
      expect(u.affectedRows).toBe(1);
    });
  });

  it('CARE-R7: sender·receiver 모두 care_notify 실행 42501', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    for (const uid of [mom, kid]) {
      expect(await pgErrorCode(db.as(uid, (q) => q.query(`select public.care_notify($1, 'accepted')`, [id])))).toBe(
        '42501',
      );
    }
  });

  it('CARE-R6: 보호자가 receiver_id·status를 일반 update로 바꾸면 거부', async () => {
    const { mom, kid, other, gid } = await setup();
    const id = await create(mom, kid, gid);
    const attempts = [
      (q: Queryable) => q.query(`update public.care_reminders set receiver_id = $2 where id = $1`, [id, other]),
      (q: Queryable) => q.query(`update public.care_reminders set status = 'active' where id = $1`, [id]),
    ];
    for (const run of attempts) {
      expect(await pgErrorCode(db.as(mom, run))).toBe('42501');
      // 컬럼 권한이 먼저 막는다. 트리거(두 번째 방어)는 권한을 우회한 연결에서도 막는다
      await expectPgError(run(db.admin), 'care_protected_column');
    }
  });

  it('CARE-R6: 보호자가 id를 일반 update로 바꾸면 거부(42501)', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    const run = (q: Queryable) =>
      q.query(`update public.care_reminders set id = gen_random_uuid() where id = $1`, [id]);
    expect(await pgErrorCode(db.as(mom, run))).toBe('42501');
  });

  it('CARE-R6: 보호 컬럼 트리거는 두 번째 방어로 id 변경도 care_protected_column으로 막는다', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    // 컬럼 권한이 없는 관리자 연결에서 트리거만 확인한다
    await expectPgError(
      db.admin.query(`update public.care_reminders set id = gen_random_uuid() where id = $1`, [id]),
      'care_protected_column',
    );
  });

  it('CARE-R6: 보호자가 set_config로 플래그를 켜도 status·receiver_id를 일반 update로 바꿀 수 없음', async () => {
    const { mom, kid, other, gid } = await setup();
    const id = await create(mom, kid, gid);
    for (const sql of [
      `update public.care_reminders set status = 'active' where id = $1`,
      `update public.care_reminders set receiver_id = '${other}' where id = $1`,
    ]) {
      const code = await pgErrorCode(
        db.as(mom, async (q) => {
          await q.query(`select set_config('app.care_rpc', 'on', true)`);
          await q.query(sql, [id]);
        }),
      );
      expect(code).toBe('42501');
    }
    const r = await db.admin.query<{ status: string; receiver_id: string }>(
      `select status, receiver_id::text from public.care_reminders where id = $1`,
      [id],
    );
    expect(r.rows[0]).toEqual({ status: 'pending', receiver_id: kid });
  });

  it('CARE-R6: 보호자는 시각·간격·횟수·문구·요일·켜기만 일반 update로 바꿀 수 있음', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid);
    await db.as(mom, async (q) => {
      const u = await q.query(
        `update public.care_reminders
         set days = array[1,2]::smallint[], times = array['10:00']::time[], repeat_interval_min = 10,
             max_repeats = 2, message = '바꿈', enabled = false
         where id = $1`,
        [id],
      );
      expect(u.affectedRows).toBe(1);
    });
  });

  it('CARE-R6/R8/R9/R14: declined·stopped_by_receiver·ended 알림은 일반 update로 고칠 수 없음(care_not_active)', async () => {
    const { mom, kid, other, gid } = await setup();
    const declined = await create(mom, kid, gid);
    await db.as(kid, (q) => q.query(`select public.respond_care_request($1, false)`, [declined]));
    const stopped = await create(mom, kid, gid);
    await db.as(kid, (q) => q.query(`select public.respond_care_request($1, true)`, [stopped]));
    await db.as(kid, (q) => q.query(`select public.stop_care_reminder($1)`, [stopped]));
    const active = await create(mom, kid, gid);
    await db.as(kid, (q) => q.query(`select public.respond_care_request($1, true)`, [active]));
    const pending = await create(mom, kid, gid);
    // 받는 사람을 바꾸면 기존 알림은 ended가 된다
    const ended = await create(mom, kid, gid);
    await db.as(mom, (q) => q.query(`select public.change_care_receiver($1, $2)`, [ended, other]));
    for (const id of [declined, stopped, ended]) {
      await expectPgError(
        db.as(mom, (q) => q.query(`update public.care_reminders set message = '바꿈' where id = $1`, [id])),
        'care_not_active',
      );
      await expectPgError(
        db.as(mom, (q) => q.query(`update public.care_reminders set enabled = false where id = $1`, [id])),
        'care_not_active',
      );
    }
    // pending·active는 그대로 고칠 수 있다
    for (const id of [active, pending]) {
      await db.as(mom, async (q) => {
        const u = await q.query(`update public.care_reminders set message = '바꿈' where id = $1`, [id]);
        expect(u.affectedRows).toBe(1);
      });
    }
  });
});

describe('care_notify', () => {
  it('CARE-R4/R5/R8/R9/R13: care_notify 종류별 문구와 받는 사람', async () => {
    const { mom, kid, gid } = await setup();
    const id = await create(mom, kid, gid, { message: '약 먹었니' });
    const before = (await db.outbox({ userId: mom })).length;
    const cases: [string, string][] = [
      ['accepted', "다은님이 '약 먹었니' 알림을 수락했어요"],
      ['declined', "다은님이 '약 먹었니' 알림을 거절했어요"],
      ['stopped', "다은님이 '약 먹었니' 알림을 그만 받기로 했어요"],
      ['acknowledged', "다은님이 '약 먹었니'를 확인했어요"],
      ['missed', "다은님이 '약 먹었니'를 확인하지 않았어요"],
      ['unreachable', '다은님이 알림을 받지 못할 수 있어요'],
    ];
    for (const [ev] of cases) {
      await db.admin.query(`select public.care_notify($1, $2)`, [id, ev]);
    }
    const rows = (await db.outbox({ userId: mom })).slice(before);
    expect(rows).toHaveLength(cases.length);
    cases.forEach(([, body], i) => {
      expect(rows[i]).toMatchObject({
        kind: 'care_status',
        group_id: gid,
        title: '챙겨주기',
        body,
        data: { kind: 'care_status', reminderId: id, groupId: gid },
      });
    });
    // request는 받는 사람에게만 간다
    await db.admin.query(`select public.care_notify($1, 'request')`, [id]);
    expect((await db.outbox({ userId: kid })).filter((r) => r.kind === 'care_request')).toHaveLength(2);
    expect(await db.outbox({ userId: mom })).toHaveLength(before + cases.length);
  });
});

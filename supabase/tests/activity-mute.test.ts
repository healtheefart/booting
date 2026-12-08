/**
 * 활동 소식 알림 따로 끄기(03-chat CHAT-R18, 08-social SOC-R15, M9 Task 1)
 * group_members.activity_muted, profiles.notify_activity, set_activity_muted, set_notify_settings 4인자
 */
import { randomUUID } from 'node:crypto';

import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge, recordAt } from './helpers/fixtures';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(async () => {
  // 기본 챌린지 기간(11/01~12/31) 안으로 시각을 고정한다
  await db.setNow(kst('2026-11-23 12:00'));
});
afterEach(async () => {
  await db.setNow(null);
});
afterAll(async () => {
  await db.close();
});

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

async function sendText(groupId: string, senderId: string, body: string): Promise<string> {
  const id = randomUUID();
  await db.admin.query(
    `insert into public.messages (id, group_id, sender_id, type, body) values ($1, $2, $3, 'text', $4)`,
    [id, groupId, senderId, body],
  );
  return id;
}

const memberRow = async (gid: string, uid: string) =>
  (
    await db.admin.query<{ activity_muted: boolean; chat_muted: boolean }>(
      'select activity_muted, chat_muted from public.group_members where group_id = $1 and user_id = $2',
      [gid, uid],
    )
  ).rows[0]!;

const setMember = (gid: string, uid: string, col: 'chat_muted' | 'activity_muted', value: boolean) =>
  db.admin.query(`update public.group_members set ${col} = $3 where group_id = $1 and user_id = $2`, [gid, uid, value]);

const kindsTo = async (gid: string, uid: string) =>
  (await db.outbox({ groupId: gid })).filter((r) => r.user_id === uid).map((r) => r.kind);

describe('기본값', () => {
  it('CHAT-R18: 기본은 activity_muted false, notify_activity true', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    expect((await memberRow(gid, b)).activity_muted).toBe(false);
    const p = await db.admin.query<{ notify_activity: boolean }>(
      'select notify_activity from public.profiles where id = $1',
      [b],
    );
    expect(p.rows[0]!.notify_activity).toBe(true);
  });
});

describe('활동 소식 푸시 대상', () => {
  it('CHAT-R18: activity_muted 멤버에게는 activity 행이 없고 같은 그룹 다른 멤버에게는 있다', async () => {
    const a = await onboarded();
    const off = await onboarded();
    const on = await onboarded();
    const gid = await db.seedGroup(a, [off, on]);
    await setMember(gid, off, 'activity_muted', true);
    const cid = await makeChallenge(db, a, { group_id: gid });

    await recordAt(db, a, cid, kst('2026-11-23 10:00'));

    expect(await kindsTo(gid, off)).toEqual([]);
    expect(await kindsTo(gid, on)).toEqual(['activity']);
  });

  it('CHAT-R18: notify_activity false인 사람에게는 어느 그룹의 activity 행도 없다', async () => {
    const a = await onboarded();
    const off = await onboarded();
    const on = await onboarded();
    const g1 = await db.seedGroup(a, [off, on]);
    const g2 = await db.seedGroup(a, [off, on]);
    await db.as(off, (q) => q.query('select public.set_notify_settings(null, null, null, false)'));
    const c1 = await makeChallenge(db, a, { group_id: g1 });
    const c2 = await makeChallenge(db, a, { group_id: g2 });

    await recordAt(db, a, c1, kst('2026-11-23 10:00'));
    await recordAt(db, a, c2, kst('2026-11-23 10:05'));

    expect(await kindsTo(g1, off)).toEqual([]);
    expect(await kindsTo(g2, off)).toEqual([]);
    expect(await kindsTo(g1, on)).toEqual(['activity']);
    expect(await kindsTo(g2, on)).toEqual(['activity']);
  });

  it('CHAT-R18: chat_muted만 켠 멤버는 activity 행을 받고 chat 행은 받지 않는다', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await setMember(gid, b, 'chat_muted', true);
    const cid = await makeChallenge(db, a, { group_id: gid });

    await sendText(gid, a, '안녕');
    await recordAt(db, a, cid, kst('2026-11-23 10:00'));

    expect(await kindsTo(gid, b)).toEqual(['activity']);
  });

  it('CHAT-R18: activity_muted 멤버도 chat 행은 받는다', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);
    await setMember(gid, b, 'activity_muted', true);
    const cid = await makeChallenge(db, a, { group_id: gid });

    await sendText(gid, a, '안녕');
    await recordAt(db, a, cid, kst('2026-11-23 10:00'));

    expect(await kindsTo(gid, b)).toEqual(['chat']);
  });

  it('CHAT-R18: 활동 소식은 기록한 본인·나간 멤버·기록한 사람을 차단한 멤버에게 가지 않는다', async () => {
    const a = await onboarded();
    const on = await onboarded();
    const left = await onboarded();
    const blocker = await onboarded();
    const gid = await db.seedGroup(a, [on, left, blocker]);
    const cid = await makeChallenge(db, a, { group_id: gid });
    await db.as(left, (q) => q.query('select public.leave_group($1)', [gid]));
    await db.as(blocker, (q) => q.query('select public.block_user($1)', [a]));

    await recordAt(db, a, cid, kst('2026-11-23 10:00'));

    const activity = (await db.outbox({ groupId: gid })).filter((r) => r.kind === 'activity');
    expect(activity.map((r) => r.user_id)).toEqual([on]);
  });

  it('CHAT-R18: 1대1 방에서도 activity_muted 멤버에게는 activity 행이 없다', async () => {
    const a = await onboarded('가람');
    const b = await onboarded('나래');
    const c = await onboarded('다온');
    await db.seedGroup(a, [b, c]);
    const roomOf = (from: string, to: string) =>
      db.as(
        from,
        async (q) =>
          (await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [to])).rows[0]!.id,
      );
    const muted = await roomOf(a, b);
    const open = await roomOf(a, c);
    await db.as(b, (q) => q.query('select public.set_activity_muted($1, true)', [muted]));
    const c1 = await makeChallenge(db, a, { group_id: muted });
    const c2 = await makeChallenge(db, a, { group_id: open });

    await recordAt(db, a, c1, kst('2026-11-23 10:00'));
    await recordAt(db, a, c2, kst('2026-11-23 10:05'));

    expect(await kindsTo(muted, b)).toEqual([]);
    // 끄지 않은 1대1 방은 그대로 받고, 제목은 기록한 사람 닉네임이다
    const rows = (await db.outbox({ groupId: open })).filter((r) => r.user_id === c);
    expect(rows.map((r) => [r.kind, r.title])).toEqual([['activity', '가람']]);
  });
});

describe('옮기기', () => {
  it('CHAT-R18: 옮기기 - 마이그레이션 전 chat_muted true였던 행은 activity_muted true', async () => {
    // 이 마이그레이션 바로 앞에서 멈춘 DB: 채팅 알림을 끈 방은 활동 소식도 꺼져 있던 때
    const old = await createTestDb({ stopBefore: '20261123000901' });
    try {
      const a = await old.createUser({ onboarded: true });
      const muted = await old.createUser({ onboarded: true });
      const plain = await old.createUser({ onboarded: true });
      const gid = await old.seedGroup(a, [muted, plain]);
      await old.admin.query('update public.group_members set chat_muted = true where group_id = $1 and user_id = $2', [
        gid,
        muted,
      ]);

      await old.applyRemainingMigrations();

      const row = async (uid: string) =>
        (
          await old.admin.query<{ chat_muted: boolean; activity_muted: boolean }>(
            'select chat_muted, activity_muted from public.group_members where group_id = $1 and user_id = $2',
            [gid, uid],
          )
        ).rows[0]!;
      expect(await row(muted)).toEqual({ chat_muted: true, activity_muted: true });
      expect(await row(plain)).toEqual({ chat_muted: false, activity_muted: false });
    } finally {
      await old.close();
    }
  });
});

describe('set_activity_muted', () => {
  it('CHAT-R18: set_activity_muted는 본인 행만 바꾼다', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const gid = await db.seedGroup(a, [b]);

    await db.as(b, (q) => q.query('select public.set_activity_muted($1, true)', [gid]));
    expect((await memberRow(gid, b)).activity_muted).toBe(true);
    expect((await memberRow(gid, a)).activity_muted).toBe(false);
    // chat_muted는 건드리지 않는다
    expect((await memberRow(gid, b)).chat_muted).toBe(false);

    await db.as(b, (q) => q.query('select public.set_activity_muted($1, false)', [gid]));
    expect((await memberRow(gid, b)).activity_muted).toBe(false);

    // 직접 update는 막힌다(쓰기는 RPC만): 권한 오류이거나 0행
    for (const target of [a, b]) {
      let affected = 0;
      const code = await pgErrorCode(
        db.as(b, async (q) => {
          affected =
            (
              await q.query(
                'update public.group_members set activity_muted = true where group_id = $1 and user_id = $2',
                [gid, target],
              )
            ).affectedRows ?? 0;
        }),
      );
      expect(code === '42501' || (code === undefined && affected === 0)).toBe(true);
    }
    expect((await memberRow(gid, b)).activity_muted).toBe(false);
    expect((await memberRow(gid, a)).activity_muted).toBe(false);
  });

  it('CHAT-R18: 멤버가 아닌 그룹 id로 set_activity_muted를 불러도 아무 행도 바뀌지 않는다', async () => {
    const a = await onboarded();
    const b = await onboarded();
    const outsider = await onboarded();
    const gid = await db.seedGroup(a, [b]);

    // set_chat_muted와 같이 not_member로 거절한다
    expect(
      await pgErrorCode(db.as(outsider, (q) => q.query('select public.set_activity_muted($1, true)', [gid]))),
    ).toBe('P0001');
    const rows = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.group_members where group_id = $1 and activity_muted',
      [gid],
    );
    expect(rows.rows[0]!.n).toBe(0);
  });

  it('CHAT-R18: anon은 set_activity_muted를 실행할 수 없다', async () => {
    const a = await onboarded();
    const gid = await db.seedGroup(a, []);
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.set_activity_muted($1, true)', [gid])))).toBe(
      '42501',
    );
    expect((await memberRow(gid, a)).activity_muted).toBe(false);
  });
});

describe('알림 설정', () => {
  it('SOC-R15: set_notify_settings 4인자로 notify_activity를 바꾼다', async () => {
    const a = await onboarded();
    const read = async () =>
      (
        await db.admin.query<{ notify_chat: boolean; notify_activity: boolean }>(
          'select notify_chat, notify_activity from public.profiles where id = $1',
          [a],
        )
      ).rows[0]!;

    await db.as(a, (q) =>
      q.query('select public.set_notify_settings($1::boolean, $2::boolean, $3::boolean, $4::boolean)', [
        null,
        null,
        null,
        false,
      ]),
    );
    expect(await read()).toEqual({ notify_chat: true, notify_activity: false });

    const allowed = async () =>
      (await db.admin.query<{ ok: boolean }>(`select public.push_allowed($1, 'activity') as ok`, [a])).rows[0]!.ok;
    expect(await allowed()).toBe(false);

    await db.as(a, (q) => q.query('select public.set_notify_settings(null, null, null, true)'));
    expect(await read()).toEqual({ notify_chat: true, notify_activity: true });
    expect(await allowed()).toBe(true);

    // 로그인 안 했으면 거절
    expect(
      await pgErrorCode(db.as(null, (q) => q.query('select public.set_notify_settings(null, null, null, false)'))),
    ).toBe('42501');
  });

  it('SOC-R15: set_notify_settings를 세 인자로 불러도 notify_activity는 그대로다', async () => {
    const a = await onboarded();
    await db.as(a, (q) => q.query('select public.set_notify_settings(null, null, null, false)'));
    // 앱(M9 Task 2 전)과 기존 테스트가 쓰는 세 인자 호출: 4번째 인자 기본값 null
    await db.as(a, (q) =>
      q.query('select public.set_notify_settings($1::boolean, $2::boolean, $3::boolean)', [false, null, null]),
    );
    const r = await db.admin.query<{ notify_chat: boolean; notify_activity: boolean }>(
      'select notify_chat, notify_activity from public.profiles where id = $1',
      [a],
    );
    expect(r.rows[0]).toEqual({ notify_chat: false, notify_activity: false });
  });
});

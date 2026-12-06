/**
 * 알림 종류별 설정(08-social SOC-R15, 03-chat CHAT-R8, M8 Task 2)
 * profiles.notify_chat·notify_challenge·notify_note, push_allowed, set_notify_settings
 */
import { randomUUID } from 'node:crypto';

import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge, recordAt } from './helpers/fixtures';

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

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

type Settings = { notify_chat: boolean; notify_challenge: boolean; notify_note: boolean };
const settingsOf = async (uid: string): Promise<Settings> =>
  (
    await db.admin.query<Settings>(
      'select notify_chat, notify_challenge, notify_note from public.profiles where id = $1',
      [uid],
    )
  ).rows[0]!;

const setSettings = (uid: string | null, chat: boolean | null, challenge: boolean | null, note: boolean | null) =>
  db.as(uid, (q) =>
    q.query('select public.set_notify_settings($1::boolean, $2::boolean, $3::boolean)', [chat, challenge, note]),
  );

describe('알림 설정 칼럼', () => {
  it('SOC-R15: 기본은 세 가지 모두 켜짐', async () => {
    const a = await onboarded();
    expect(await settingsOf(a)).toEqual({ notify_chat: true, notify_challenge: true, notify_note: true });
    // 본인은 자기 행을 읽을 수 있다
    const own = await db.as(a, (q) =>
      q.query<Settings>('select notify_chat, notify_challenge, notify_note from public.profiles where id = $1', [a]),
    );
    expect(own.rows).toEqual([{ notify_chat: true, notify_challenge: true, notify_note: true }]);
  });

  it('SOC-R15: 본인만 자기 설정을 바꾼다', async () => {
    const a = await onboarded();
    const b = await onboarded();
    await db.seedGroup(a, [b]);

    // 다른 사람 행 직접 update: 칼럼 update 권한이 없어 늘 권한 오류, 값은 그대로
    for (const col of ['notify_chat', 'notify_challenge', 'notify_note']) {
      expect(
        await pgErrorCode(db.as(b, (q) => q.query(`update public.profiles set ${col} = false where id = $1`, [a]))),
      ).toBe('42501');
      // 본인 행도 직접 update는 막힌다(쓰기는 RPC만)
      expect(
        await pgErrorCode(db.as(a, (q) => q.query(`update public.profiles set ${col} = false where id = $1`, [a]))),
      ).toBe('42501');
    }
    expect(await settingsOf(a)).toEqual({ notify_chat: true, notify_challenge: true, notify_note: true });

    // RPC는 auth.uid() 행만 바꾼다
    await setSettings(b, false, null, null);
    expect(await settingsOf(b)).toEqual({ notify_chat: false, notify_challenge: true, notify_note: true });
    expect(await settingsOf(a)).toEqual({ notify_chat: true, notify_challenge: true, notify_note: true });

    // null 인자는 그대로 둔다(다른 기기에서 바꾼 칸을 덮어쓰지 않음)
    await setSettings(b, null, false, null);
    expect(await settingsOf(b)).toEqual({ notify_chat: false, notify_challenge: false, notify_note: true });
    await setSettings(b, true, null, false);
    expect(await settingsOf(b)).toEqual({ notify_chat: true, notify_challenge: false, notify_note: false });

    // anon은 RPC를 부를 수 없다
    expect(await pgErrorCode(setSettings(null, false, false, false))).toBe('42501');
  });

  it('SOC-R15: 다른 사람의 알림 설정은 읽을 수 없다', async () => {
    const a = await onboarded();
    const b = await onboarded();
    await db.seedGroup(a, [b]);
    const r = await db.as(b, (q) =>
      q.query('select notify_chat, notify_challenge, notify_note from public.profiles where id = $1', [a]),
    );
    expect(r.rows).toHaveLength(0);

    const cols = await db.admin.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'public_profiles' and column_name like 'notify%'`,
    );
    expect(cols.rows).toHaveLength(0);
  });
});

describe('push_allowed', () => {
  it('SOC-R15: push_allowed는 authenticated가 직접 부를 수 없다', async () => {
    const a = await onboarded();
    expect(await pgErrorCode(db.as(a, (q) => q.query(`select public.push_allowed($1, 'chat')`, [a])))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query(`select public.push_allowed($1, 'chat')`, [a])))).toBe('42501');

    // 판정 자체(슈퍼유저로 확인): 종류별 칸, 그 밖은 true
    await setSettings(a, false, false, false);
    const allowed = async (kind: string) =>
      (await db.admin.query<{ ok: boolean }>('select public.push_allowed($1, $2) as ok', [a, kind])).rows[0]!.ok;
    expect(await allowed('chat')).toBe(false);
    expect(await allowed('challenge_alarm')).toBe(false);
    expect(await allowed('note')).toBe(false);
    expect(await allowed('note_reply')).toBe(false);
    expect(await allowed('activity')).toBe(true);
    await setSettings(a, true, null, null);
    expect(await allowed('chat')).toBe(true);
  });
});

describe('채팅 푸시', () => {
  it('CHAT-R8: notify_chat을 끈 멤버에게는 채팅 푸시가 outbox에 들어가지 않는다', async () => {
    const a = await onboarded('보낸이');
    const off = await onboarded('끈사람');
    const on = await onboarded('켠사람');
    const gid = await db.seedGroup(a, [off, on]);
    await setSettings(off, false, null, null);

    const mid = (
      await db.as(a, (q) =>
        q.query<{ id: string }>(
          `insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', '안녕') returning id`,
          [gid, a],
        ),
      )
    ).rows[0]!.id;
    const chatTo = async (uid: string, id: string) =>
      (await db.outbox({ userId: uid })).filter((r) => r.kind === 'chat' && r.message_id === id);
    expect(await chatTo(off, mid)).toHaveLength(0);
    expect(await chatTo(on, mid)).toHaveLength(1);

    // 사진 메시지도 같은 채팅 푸시라 빠진다
    const iid = randomUUID();
    await db.as(a, (q) =>
      q.query(
        `insert into public.messages (id, group_id, sender_id, type, image_path) values ($1, $2, $3, 'image', $4)`,
        [iid, gid, a, `${gid}/${iid}.jpg`],
      ),
    );
    expect(await chatTo(off, iid)).toHaveLength(0);
    expect(await chatTo(on, iid)).toHaveLength(1);
  });

  it('CHAT-R8: notify_chat을 꺼도 활동 소식 푸시는 간다', async () => {
    // 기본 챌린지 기간(11/01~12/31) 안으로 시각을 고정한다
    await db.setNow(kst('2026-11-23 12:00'));
    const a = await onboarded('기록한이');
    const off = await onboarded('끈사람');
    const gid = await db.seedGroup(a, [off]);
    const cid = await makeChallenge(db, a, { group_id: gid, title: '헬스 30일' });
    await setSettings(off, false, null, null);

    const rid = await recordAt(db, a, cid, kst('2026-11-23 09:00'));
    const msg = await db.admin.query<{ id: string }>(
      `select id::text as id from public.messages where ref_type = 'record' and ref_id = $1 and system_kind = 'activity'`,
      [rid],
    );
    expect(msg.rows).toHaveLength(1);
    const activityTo = (await db.outbox({ userId: off })).filter(
      (r) => r.kind === 'activity' && r.message_id === msg.rows[0]!.id,
    );
    expect(activityTo).toHaveLength(1);
  });
});

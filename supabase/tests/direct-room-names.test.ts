import { randomUUID } from 'node:crypto';

import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt } from './helpers/fixtures';

// 1대1 방 나만 보는 방 이름(GRP-R22, GRP-R24, CHAT-R8, ADR-0039). M8 Task 12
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

const NOW = kst('2026-12-08 12:00');

const setName = (uid: string | null, gid: string, name: string | null) =>
  db.as(uid, (q) => q.query('select public.set_direct_room_name($1, $2)', [gid, name]));

/** uid로 읽은 방 이름 행(RLS 적용) */
const namesSeenBy = async (uid: string, gid: string) =>
  db.as(uid, async (q) => {
    const r = await q.query<{ user_id: string; name: string }>(
      'select user_id::text as user_id, name from public.direct_room_names where group_id = $1 order by user_id',
      [gid],
    );
    return r.rows;
  });

const storedName = async (gid: string, uid: string) =>
  (
    await db.admin.query<{ name: string }>(
      'select name from public.direct_room_names where group_id = $1 and user_id = $2',
      [gid, uid],
    )
  ).rows[0]?.name;

const ensure = (uid: string, other: string) =>
  db.as(uid, async (q) => {
    const r = await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [other]);
    return r.rows[0]!.id;
  });

const leave = (uid: string, gid: string) => db.as(uid, (q) => q.query('select public.leave_group($1)', [gid]));

/** a(가람)·b(나래)가 같은 그룹에 있고 둘의 1대1 방이 열려 있다 */
async function pairRoom() {
  await db.setNow(NOW);
  const a = await db.createUser({ nickname: '가람', onboarded: true });
  const gid = await makeGroup(db, a, '우리집');
  const b = await addMember(db, gid, a, '나래');
  const room = await ensure(a, b);
  await db.setNow(NOW);
  return { a, b, gid, room };
}

/** 받는 사람별 push 제목(kind 하나) */
const titles = async (room: string, kind: string) =>
  Object.fromEntries(
    (await db.outbox({ groupId: room })).filter((o) => o.kind === kind).map((o) => [o.user_id, o.title]),
  );

describe('방 이름 저장(GRP-R22)', () => {
  it('GRP-R22: 1대1 방 이름은 본인만 읽고 쓴다', async () => {
    const { a, b, gid, room } = await pairRoom();
    const c = await addMember(db, gid, a, '다솜');
    await setName(a, room, '우리 엄마');
    await setName(b, room, '큰딸');

    expect(await namesSeenBy(a, room)).toEqual([{ user_id: a, name: '우리 엄마' }]);
    expect(await namesSeenBy(b, room)).toEqual([{ user_id: b, name: '큰딸' }]);
    expect(await namesSeenBy(c, room)).toEqual([]);
    // 로그인하지 않으면 표를 읽을 권한이 없다
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.direct_room_names')))).toBe('42501');

    // 표에 직접 쓰는 길은 없다(RPC만)
    expect(
      await pgErrorCode(
        db.as(a, (q) =>
          q.query(`insert into public.direct_room_names (group_id, user_id, name) values ($1, $2, '몰래')`, [room, b]),
        ),
      ),
    ).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(b, (q) => q.query(`update public.direct_room_names set name = '몰래' where group_id = $1`, [room])),
      ),
    ).toBe('42501');
    expect(await storedName(room, a)).toBe('우리 엄마');
  });

  it('GRP-R22: 방 이름은 1~20자(앞뒤 공백 제외), 지우면 행이 없어진다', async () => {
    const { a, room } = await pairRoom();
    await setName(a, room, '  엄마  ');
    expect(await storedName(room, a)).toBe('엄마');

    await setName(a, room, '가'.repeat(20));
    expect(await storedName(room, a)).toBe('가'.repeat(20));
    await expectPgError(setName(a, room, '가'.repeat(21)), 'invalid_room_name');
    expect(await storedName(room, a)).toBe('가'.repeat(20));

    await setName(a, room, '   ');
    expect(await storedName(room, a)).toBeUndefined();
    await setName(a, room, '엄마');
    await setName(a, room, null);
    expect(await storedName(room, a)).toBeUndefined();

    // DB 제약이 마지막 방어선
    await expect(
      db.admin.query(`insert into public.direct_room_names (group_id, user_id, name) values ($1, $2, ' 공백 ')`, [
        room,
        a,
      ]),
    ).rejects.toThrow();
    await expect(
      db.admin.query(`insert into public.direct_room_names (group_id, user_id, name) values ($1, $2, $3)`, [
        room,
        a,
        '가'.repeat(21),
      ]),
    ).rejects.toThrow();
  });

  it('GRP-R22: 나간 방·남의 방·일반 그룹에는 방 이름을 쓸 수 없다', async () => {
    const { a, b, gid, room } = await pairRoom();
    const c = await addMember(db, gid, a, '다솜');

    // 남의 방(멤버가 아님)
    await expectPgError(setName(c, room, '몰래'), 'not_member');
    // 로그인 안 함
    expect(await pgErrorCode(setName(null, room, '몰래'))).toBe('42501');
    // 일반 그룹
    await expectPgError(setName(a, gid, '우리집2'), 'direct_not_allowed');
    // 나간 방, 상대가 나가 닫힌 방
    await leave(b, room);
    await expectPgError(setName(b, room, '몰래'), 'not_member');
    await expectPgError(setName(a, room, '엄마'), 'direct_closed');

    expect(
      (await db.admin.query('select 1 from public.direct_room_names where group_id in ($1, $2)', [room, gid])).rows,
    ).toEqual([]);
  });

  it('GRP-R22: 탈퇴하면 내 방 이름이 지워진다', async () => {
    const { a, b, room } = await pairRoom();
    await setName(a, room, '우리 엄마');
    await setName(b, room, '큰딸');
    await db.asService((q) => q.query('select public.delete_account_data($1)', [a]));
    expect(await storedName(room, a)).toBeUndefined();
    expect(await storedName(room, b)).toBe('큰딸');
  });
});

describe('푸시 제목(GRP-R24, CHAT-R8)', () => {
  it('CHAT-R8: 1대1 방 알림 제목은 받는 사람이 정한 방 이름, 없으면 보낸 사람 닉네임', async () => {
    const { a, b, room } = await pairRoom();
    const sendText = (uid: string, body: string) =>
      db.as(uid, (q) =>
        q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', $3)`, [
          room,
          uid,
          body,
        ]),
      );

    // 이름이 없으면 보낸 사람 닉네임
    await sendText(a, '첫 글');
    expect(await titles(room, 'chat')).toEqual({ [b]: '가람' });
    await db.admin.query('delete from public.push_outbox where group_id = $1', [room]);

    // 두 사람이 모두 이름을 정하면 받는 사람 것만 쓴다
    await setName(a, room, '우리 엄마');
    await setName(b, room, '큰딸');

    // 채팅
    await sendText(a, '안녕');
    await sendText(b, '응');
    const chat = (await db.outbox({ groupId: room })).filter((o) => o.kind === 'chat');
    expect(chat.map((o) => [o.user_id, o.title])).toEqual([
      [b, '큰딸'],
      [a, '우리 엄마'],
    ]);

    // 활동 소식
    const cid = await makeChallenge(db, a, { group_id: room });
    await recordAt(db, a, cid, kst('2026-12-08 12:30'));
    expect(await titles(room, 'activity')).toEqual({ [b]: '큰딸' });

    // 쪽지와 쪽지 답장
    await db.setNow(NOW);
    const sent = await db.as(a, async (q) => {
      const r = await q.query<{ res: { sent: string[] } }>('select public.send_note($1, $2, null) as res', [
        room,
        '오늘 뭐 했어?',
      ]);
      return r.rows[0]!.res;
    });
    expect(sent.sent).toEqual([b]);
    expect(await titles(room, 'note')).toEqual({ [b]: '큰딸' });
    const noteId = (
      await db.admin.query<{ id: string }>('select id::text as id from public.notes where room_id = $1', [room])
    ).rows[0]!.id;
    const clientId = randomUUID();
    await db.as(b, (q) =>
      q.query('select public.submit_note_reply($1, $2, $3, null, $4)', [
        noteId,
        clientId,
        `${room}/notes/${noteId}/${b}-${clientId}.mp4`,
        new Date(Date.parse(NOW) + 60_000).toISOString(),
      ]),
    );
    expect(await titles(room, 'note_reply')).toEqual({ [a]: '우리 엄마' });

    // 챌린지 알림(받는 사람마다)
    await db.as(b, (q) => q.query('select public.join_challenge($1)', [cid]));
    await db.as(a, (q) =>
      q.query('select public.set_challenge_alarms($1::uuid, $2::jsonb, null, null)', [
        cid,
        JSON.stringify([{ weekdays: [1], time: '08:00' }]),
      ]),
    );
    await db.setNow(kst('2026-12-14 08:00'));
    await db.asService((q) => q.query('select public.challenge_alarm_tick()'));
    expect(await titles(room, 'challenge_alarm')).toEqual({ [a]: '우리 엄마', [b]: '큰딸' });
  });

  it('GRP-R24: 일반 그룹 푸시 제목은 그룹 이름 그대로', async () => {
    const { a, b, gid } = await pairRoom();
    await db.as(a, (q) =>
      q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', '안녕')`, [
        gid,
        a,
      ]),
    );
    expect(await titles(gid, 'chat')).toEqual({ [b]: '우리집' });
  });
});

describe('보안', () => {
  it('GRP-R22: 방 이름 helper는 authenticated가 부를 수 없다', async () => {
    const { a, b, room } = await pairRoom();
    await setName(b, room, '큰딸');
    for (const role of [a, null]) {
      expect(
        await pgErrorCode(db.as(role, (q) => q.query('select public.direct_room_name_for($1, $2)', [room, b]))),
      ).toBe('42501');
    }
  });

  it('GRP-R22: 푸시 제목 트리거·helper·RPC는 search_path가 비어 있고 anon이 부를 수 없다', async () => {
    const fns = ['public.direct_room_name_for(uuid, uuid)', 'public.push_outbox_room_title()'];
    for (const fn of fns) {
      for (const role of ['anon', 'authenticated']) {
        const r = await db.admin.query<{ ok: boolean }>(`select has_function_privilege($1, $2, 'execute') as ok`, [
          role,
          fn,
        ]);
        expect(r.rows[0]!.ok).toBe(false);
      }
    }
    const setter = await db.admin.query<{ anon: boolean; auth: boolean }>(
      `select has_function_privilege('anon', 'public.set_direct_room_name(uuid, text)', 'execute') as anon,
              has_function_privilege('authenticated', 'public.set_direct_room_name(uuid, text)', 'execute') as auth`,
    );
    expect(setter.rows[0]).toEqual({ anon: false, auth: true });

    const cfg = await db.admin.query<{ proname: string; secdef: boolean; config: string[] | null }>(
      `select p.proname, p.prosecdef as secdef, p.proconfig as config
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('direct_room_name_for', 'push_outbox_room_title', 'set_direct_room_name')
        order by p.proname`,
    );
    expect(cfg.rows).toHaveLength(3);
    for (const row of cfg.rows) {
      expect(row.secdef).toBe(true);
      expect(row.config).toEqual(['search_path=""']);
    }
  });

  it('GRP-R22: 방 이름 표는 Realtime에 들어 있지 않다', async () => {
    const r = await db.admin.query(
      `select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'direct_room_names'`,
    );
    expect(r.rows).toEqual([]);
  });
});

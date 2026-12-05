import { randomUUID } from 'node:crypto';

import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, makeInvite } from './helpers/fixtures';

// 1대1 방(GRP-R21~R23)과 그룹 수 상한 없앰(GRP-R18). M8 Task 3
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

const ensure = (uid: string, other: string) =>
  db.as(uid, async (q) => {
    const r = await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [other]);
    return r.rows[0]!.id;
  });

const find = (uid: string, other: string) =>
  db.as(uid, async (q) => {
    const r = await q.query<{ id: string | null }>('select public.find_direct_room($1)::text as id', [other]);
    return r.rows[0]!.id;
  });

const leave = (uid: string, gid: string) => db.as(uid, (q) => q.query('select public.leave_group($1)', [gid]));

const sendText = (uid: string, gid: string, body = '안녕') =>
  db.as(uid, (q) =>
    q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', $3)`, [
      gid,
      uid,
      body,
    ]),
  );

const visibleMessages = async (uid: string, gid: string) =>
  db.as(uid, async (q) => {
    const r = await q.query<{ n: number }>('select count(*)::int as n from public.messages where group_id = $1', [gid]);
    return r.rows[0]!.n;
  });

const count = async (sql: string, params: unknown[]) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]!.n;

const errorMessage = async (p: Promise<unknown>): Promise<string | undefined> => {
  try {
    await p;
    return undefined;
  } catch (e) {
    return (e as { message?: string }).message;
  }
};

/** a와 b가 같은 그룹(kind = 'group')에 있게 만든다. 그룹 id와 b를 돌려준다 */
async function pair(): Promise<{ a: string; b: string; gid: string }> {
  const a = await onboarded('가람');
  const gid = await makeGroup(db, a);
  const b = await addMember(db, gid, a, '나래');
  return { a, b, gid };
}

describe('1대1 방 열기(GRP-R21)', () => {
  it('GRP-R21: 같은 그룹 현재 멤버와만 만든다', async () => {
    const { a, b } = await pair();
    const stranger = await onboarded('남남');
    await expectPgError(ensure(a, stranger), 'direct_not_shared_group');
    const room = await ensure(a, b);
    const g = await db.admin.query<{ kind: string; name: string | null }>(
      'select kind, name from public.groups where id = $1',
      [room],
    );
    expect(g.rows).toEqual([{ kind: 'direct', name: null }]);
    const m = await db.admin.query<{ user_id: string; role: string }>(
      'select user_id::text as user_id, role from public.group_members where group_id = $1 and left_at is null order by user_id',
      [room],
    );
    expect(m.rows).toEqual([a, b].sort().map((user_id) => ({ user_id, role: 'member' })));
    // 시스템 입장 메시지를 남기지 않는다
    expect(await count('public.messages where group_id = $1', [room])).toBe(0);
  });

  it('GRP-R21: 함께 있던 그룹을 나간 사람과는 새로 만들지 않는다', async () => {
    const { a, b, gid } = await pair();
    await addMember(db, gid, a); // 그룹이 남게 한 명 더
    await leave(b, gid);
    await expectPgError(ensure(a, b), 'direct_not_shared_group');
    await expectPgError(ensure(b, a), 'direct_not_shared_group');
  });

  it('GRP-R21: 1대1 방만 함께 있으면 새로 만들지 않는다', async () => {
    const { a, b, gid } = await pair();
    const c = await addMember(db, gid, a);
    const room = await ensure(b, c);
    await leave(b, gid);
    // b와 c는 1대1 방만 함께 있다. 그 방은 그대로 쓰지만, 닫힌 뒤 새로 만들지는 못한다
    expect(await ensure(c, b)).toBe(room);
    await leave(c, room);
    await expectPgError(ensure(b, c), 'direct_not_shared_group');
  });

  it('GRP-R21: 차단 관계면 만들지 않는다', async () => {
    const { a, b } = await pair();
    await db.as(a, (q) => q.query('select public.block_user($1)', [b]));
    await expectPgError(ensure(a, b), 'direct_blocked');
    // 나를 차단한 사람과는 '같은 그룹에 없음'과 같은 이유로 거절된다(SOC-R12, 결정 M8-1대1 방 차단 사실 노출)
    await expectPgError(ensure(b, a), 'direct_not_shared_group');
    expect(await count('public.direct_rooms where $1 in (user_low, user_high)', [a])).toBe(0);
  });

  it('SOC-R12: 나를 차단한 사람과 1대1 방이 안 될 때 거절 이유가 같은 그룹에 없을 때와 같다', async () => {
    const { a, b } = await pair();
    const stranger = await onboarded();
    await db.as(a, (q) => q.query('select public.block_user($1)', [b]));
    const blockedByOther = await errorMessage(ensure(b, a));
    const notShared = await errorMessage(ensure(b, stranger));
    expect(blockedByOther).toBeDefined();
    expect(blockedByOther).toBe(notShared);
  });

  it('GRP-R21: 두 사람 사이에 열린 방은 하나', async () => {
    const { a, b } = await pair();
    const results = await Promise.all([ensure(a, b), ensure(b, a), ensure(a, b)]);
    expect(new Set(results).size).toBe(1);
    expect(await ensure(b, a)).toBe(results[0]);
    expect(await count('public.direct_rooms where closed_at is null and $1 in (user_low, user_high)', [a])).toBe(1);
    // 순서를 바꿔 저장하거나 같은 쌍을 하나 더 여는 직접 쓰기도 DB가 거부한다
    const [low, high] = [a, b].sort();
    const swapped = await pgErrorCode(
      db.admin.query(
        `with g as (insert into public.groups (kind, name) values ('direct', null) returning id)
         insert into public.direct_rooms (group_id, user_low, user_high) select id, $1, $2 from g`,
        [high, low],
      ),
    );
    expect(swapped).toBe('23514');
    const dup = await pgErrorCode(
      db.admin.query(
        `with g as (insert into public.groups (kind, name) values ('direct', null) returning id)
         insert into public.direct_rooms (group_id, user_low, user_high) select id, $1, $2 from g`,
        [low, high],
      ),
    );
    expect(dup).toBe('23505');
  });

  it('GRP-R21: find_direct_room은 방을 만들지 않는다', async () => {
    const { a, b } = await pair();
    expect(await find(a, b)).toBeNull();
    expect(await count('public.direct_rooms where $1 in (user_low, user_high)', [a])).toBe(0);
    const room = await ensure(a, b);
    expect(await find(a, b)).toBe(room);
    expect(await find(b, a)).toBe(room);
    // 다른 사람은 남의 1대1 방을 찾지 못한다(자기 방만)
    const c = await onboarded();
    expect(await find(c, a)).toBeNull();
  });
});

describe('1대1 방 규칙(GRP-R22)', () => {
  it('GRP-R22: 1대1 방은 이름이 없고 그룹은 이름이 있어야 한다(groups_name_check)', async () => {
    const u = await onboarded();
    const insert = (kind: string, name: string | null) =>
      pgErrorCode(
        db.admin.query('insert into public.groups (kind, name, created_by) values ($1, $2, $3)', [kind, name, u]),
      );
    expect(await insert('direct', '이름')).toBe('23514');
    expect(await insert('group', null)).toBe('23514');
    expect(await insert('direct', null)).toBeUndefined();
    expect(await insert('group', '우리집')).toBeUndefined();
  });

  it('GRP-R22: 1대1 방에는 초대 코드를 만들 수 없고 세 번째 사람이 들어올 수 없다', async () => {
    const { a, b } = await pair();
    const room = await ensure(a, b);
    await expectPgError(makeInvite(db, a, room), 'direct_not_allowed');
    // 초대 행이 어떻게든 생겨도 accept_invite가 거부한다
    await db.admin.query(
      `insert into public.group_invites (group_id, code, created_by, expires_at) values ($1, 'DirectCode12', $2, now() + interval '7 days')`,
      [room, a],
    );
    const c = await onboarded();
    await expectPgError(
      db.as(c, (q) => q.query('select public.accept_invite($1)', ['DirectCode12'])),
      'direct_not_allowed',
    );
    // 직접 넣어도 멤버는 두 사람뿐이다
    await expectPgError(
      db.admin.query(`insert into public.group_members (group_id, user_id) values ($1, $2)`, [room, c]),
      'direct_room_full',
    );
    expect(await count('public.group_members where group_id = $1', [room])).toBe(2);
  });

  it('GRP-R22: 1대1 방은 이름 바꾸기·내보내기·위임·삭제가 거부된다', async () => {
    const { a, b } = await pair();
    const room = await ensure(a, b);
    // 방장 권한이 생기는 경로가 있어도 막히는지 보려고 한 사람을 owner로 올린다
    await db.admin.query(`update public.group_members set role = 'owner' where group_id = $1 and user_id = $2`, [
      room,
      a,
    ]);
    const call = (sql: string, params: unknown[]) => db.as(a, (q) => q.query(sql, params));
    await expectPgError(call('select public.rename_group($1, $2)', [room, '새이름']), 'direct_not_allowed');
    await expectPgError(call('select public.kick_member($1, $2)', [room, b]), 'direct_not_allowed');
    await expectPgError(call('select public.transfer_owner($1, $2)', [room, b]), 'direct_not_allowed');
    await expectPgError(call('select public.delete_group($1)', [room]), 'direct_not_allowed');
    await expectPgError(call('select public.unban_member($1, $2)', [room, b]), 'direct_not_allowed');
    expect(await count('public.groups where id = $1 and name is null', [room])).toBe(1);
    expect(await count('public.group_members where group_id = $1 and left_at is null', [room])).toBe(2);
  });

  it('GRP-R22: 함께 있던 그룹을 나가도 1대1 방은 남는다', async () => {
    const { a, b, gid } = await pair();
    const room = await ensure(a, b);
    await leave(b, gid);
    await sendText(a, room, '아직 열려 있어요');
    await sendText(b, room, '네');
    expect(await visibleMessages(b, room)).toBe(2);
    expect(await count('public.direct_rooms where group_id = $1 and closed_at is null', [room])).toBe(1);
  });
});

describe('1대1 방 알림(CHAT-R8)', () => {
  it('CHAT-R8: 1대1 방 알림 제목은 보낸 사람 닉네임이다', async () => {
    const { a, b } = await pair();
    const room = await ensure(a, b);
    await sendText(a, room, '안녕');
    const r = await db.admin.query<{ user_id: string; title: string; body: string }>(
      `select user_id::text as user_id, title, body from public.push_outbox where group_id = $1 and kind = 'chat'`,
      [room],
    );
    expect(r.rows).toEqual([{ user_id: b, title: '가람', body: '가람: 안녕' }]);
  });
});

describe('1대1 방 나가기(GRP-R23)', () => {
  it('GRP-R23: 한 사람이 나가면 closed_at이 차고 남은 사람은 읽기만 된다', async () => {
    const { a, b } = await pair();
    const room = await ensure(a, b);
    await sendText(a, room, '첫 메시지');
    await leave(a, room);
    expect(await count('public.direct_rooms where group_id = $1 and closed_at is not null', [room])).toBe(1);
    // 보낸 메시지 1 + '가람님이 나갔어요' 1
    expect(await visibleMessages(b, room)).toBe(2);
    expect(await pgErrorCode(sendText(b, room, '보내지면 안 됨'))).toBe('42501');
    // 나간 사람은 읽지 못한다
    expect(await visibleMessages(a, room)).toBe(0);
  });

  it('GRP-R23: 닫힌 1대1 방에는 기록을 새로 남길 수 없다', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const { a, b } = await pair();
    const room = await ensure(a, b);
    const cid = await makeChallenge(db, b, { group_id: room });
    await db.insertRecord(b, cid, { capturedAt: kst('2026-11-23 11:00') });
    await leave(a, room);
    await expectPgError(
      db.insertRecord(b, cid, { capturedAt: kst('2026-11-23 11:30'), id: randomUUID() }),
      'direct_closed',
    );
  });

  it('GRP-R23: 한 사람이 나간 뒤 ensure_direct_room은 새 방을 만든다', async () => {
    const { a, b } = await pair();
    const first = await ensure(a, b);
    await leave(a, first);
    expect(await find(b, a)).toBeNull();
    const second = await ensure(b, a);
    expect(second).not.toBe(first);
    expect(await find(a, b)).toBe(second);
    // 닫힌 방은 남은 사람에게 그대로 남는다
    expect(await count('public.groups where id = $1', [first])).toBe(1);
  });

  it('GRP-R23: 둘 다 나가면 방과 메시지·챌린지가 지워진다', async () => {
    await db.setNow(kst('2026-11-23 12:00'));
    const { a, b } = await pair();
    const room = await ensure(a, b);
    await sendText(a, room);
    await makeChallenge(db, a, { group_id: room });
    await leave(a, room);
    await leave(b, room);
    expect(await count('public.groups where id = $1', [room])).toBe(0);
    expect(await count('public.messages where group_id = $1', [room])).toBe(0);
    expect(await count('public.challenges where group_id = $1', [room])).toBe(0);
    expect(await count('public.direct_rooms where group_id = $1', [room])).toBe(0);
    expect(await count(`public.storage_deletions where path = $1`, [`${room}/`])).toBeGreaterThanOrEqual(1);
  });
});

describe('그룹 수 상한 없음(GRP-R18)', () => {
  it('GRP-R18: 그룹 11개째도 만들고 들어갈 수 있다', async () => {
    const u = await onboarded();
    for (let i = 0; i < 11; i += 1) await makeGroup(db, u, `그룹${i}`);
    const other = await onboarded();
    const og = await makeGroup(db, other);
    const code = await makeInvite(db, other, og);
    const joined = await db.as(u, async (q) => {
      const r = await q.query<{ id: string }>('select public.accept_invite($1)::text as id', [code]);
      return r.rows[0]!.id;
    });
    expect(joined).toBe(og);
    expect(await count('public.group_members where user_id = $1 and left_at is null', [u])).toBe(12);
  });
});

describe('두 사람 밖(GRP-R3)', () => {
  it('GRP-R3: 1대1 방 메시지는 두 사람 밖에서 0행', async () => {
    const { a, b, gid } = await pair();
    const c = await addMember(db, gid, a);
    const room = await ensure(a, b);
    await sendText(a, room, '둘만 봐요');
    expect(await visibleMessages(c, room)).toBe(0);
    const seen = await db.as(c, async (q) => {
      const g = await q.query('select 1 from public.groups where id = $1', [room]);
      const m = await q.query('select 1 from public.group_members where group_id = $1', [room]);
      return g.rows.length + m.rows.length;
    });
    expect(seen).toBe(0);
    expect(await pgErrorCode(sendText(c, room))).toBe('42501');
  });

  it('GRP-R3: direct_rooms는 두 사람 밖에서 0행', async () => {
    const { a, b, gid } = await pair();
    const c = await addMember(db, gid, a);
    const room = await ensure(a, b);
    const rows = (uid: string) =>
      db.as(uid, async (q) => (await q.query('select group_id from public.direct_rooms')).rows.length);
    expect(await rows(c)).toBe(0);
    expect(await rows(a)).toBe(1);
    // 앱은 direct_rooms에 직접 쓸 수 없다(쓰기는 RPC만)
    expect(
      await pgErrorCode(
        db.as(c, (q) => q.query('update public.direct_rooms set closed_at = now() where group_id = $1', [room])),
      ),
    ).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(c, (q) =>
          q.query('insert into public.direct_rooms (group_id, user_low, user_high) values ($1, $2, $3)', [
            gid,
            ...[a, c].sort(),
          ]),
        ),
      ),
    ).toBe('42501');
  });
});

describe('계정 삭제(SOC-R13)', () => {
  it('SOC-R13: 1대1 방이 있는 사용자도 계정 삭제가 끝까지 된다', async () => {
    const { a, b } = await pair();
    const room = await ensure(a, b);
    await sendText(a, room, '남는 메시지');
    await db.asService((q) => q.query('select public.delete_account_data($1)', [a]));
    expect(await count('public.profiles where id = $1', [a])).toBe(0);
    // 방은 닫히고 탈퇴자 id는 남지 않는다
    expect(
      await count(
        'public.direct_rooms where group_id = $1 and closed_at is not null and $2::uuid is distinct from user_low and $2::uuid is distinct from user_high and num_nulls(user_low, user_high) = 1',
        [room, a],
      ),
    ).toBe(1);
    // 남은 사람은 지난 대화를 보고, 더 보낼 수는 없다(GRP-R23과 같음)
    expect(await visibleMessages(b, room)).toBe(1);
    expect(await pgErrorCode(sendText(b, room))).toBe('42501');
  });
});

import { randomUUID } from 'node:crypto';
import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { acceptInvite, kst, makeChallenge, makeGroup, makeInvite, recordAt } from './helpers/fixtures';

// 계정 삭제 데이터 정리(SOC-R7, R13, ADR-0007)와 하루 영상 댓글·리액션 정리(REC-R12). M5 Task 7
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

const NOW = kst('2026-11-23 12:00');

const count = async (sql: string, params: unknown[] = []) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]!.n;

const deleteAccount = (uid: string) => db.asService((q) => q.query('select public.delete_account_data($1)', [uid]));

const deleteRecord = (uid: string, id: string) => db.as(uid, (q) => q.query('select public.delete_record($1)', [id]));

const joinChallenge = (uid: string, cid: string) =>
  db.as(uid, (q) => q.query('select public.join_challenge($1)', [cid]));

type Target = { type: string; targetId?: string | null; reelUser?: string; reelChallenge?: string; reelDay?: string };
const targetArgs = (t: Target) => [
  t.type,
  t.targetId ?? null,
  t.reelUser ?? null,
  t.reelChallenge ?? null,
  t.reelDay ?? null,
];

const addComment = async (uid: string, t: Target, body: string) =>
  (
    await db.as(uid, (q) =>
      q.query<{ id: string }>('select public.add_comment($1, $2, $3, $4, $5, $6::date, $7)::text as id', [
        randomUUID(),
        ...targetArgs(t),
        body,
      ]),
    )
  ).rows[0]!.id;

const react = (uid: string, t: Target, kind = 'heart') =>
  db.as(uid, (q) => q.query('select public.toggle_reaction($1, $2, $3, $4, $5::date, $6)', [...targetArgs(t), kind]));

const reel = (user: string, challenge: string, day: string): Target => ({
  type: 'day_reel',
  reelUser: user,
  reelChallenge: challenge,
  reelDay: day,
});

const join = async (uid: string, inviter: string, gid: string) =>
  acceptInvite(db, uid, await makeInvite(db, inviter, gid));

const setJoinedAt = (gid: string, uid: string, iso: string) =>
  db.admin.query('update public.group_members set joined_at = $3 where group_id = $1 and user_id = $2', [
    gid,
    uid,
    iso,
  ]);

const recordPaths = async (ids: string[]) =>
  (
    await db.admin.query<{ video_path: string; thumb_path: string }>(
      'select video_path, thumb_path from public.records where id = any($1::uuid[]) order by id',
      [ids],
    )
  ).rows.flatMap((r) => [r.video_path, r.thumb_path]);

/**
 * A(탈퇴할 사람)·B·C.
 *   g1: A(owner)·C·B. C가 B보다 먼저 들어옴. A가 만든 챌린지 cid에 셋 다 참여, A 기록 2개(11/22, 11/23)·B 기록 1개(11/23)
 *   solo: A 혼자. A 기록 1개
 *   g3: C(owner)·A. A가 기록을 남긴 뒤 나감(이미 나간 그룹)
 * 메시지·댓글·리액션·찌르기·차단·신고·챙겨주기·그만 받기·푸시 토큰·내보냄을 만든다.
 */
async function world() {
  await db.setNow(NOW);
  const a = await db.createUser({ nickname: '에이', onboarded: true });
  const b = await db.createUser({ nickname: '비비', onboarded: true });
  const c = await db.createUser({ nickname: '씨씨', onboarded: true });

  const g1 = await makeGroup(db, a, '가족');
  await join(c, a, g1);
  await join(b, a, g1);
  await setJoinedAt(g1, a, '2026-10-01T00:00:00Z');
  await setJoinedAt(g1, c, '2026-11-01T00:00:00Z');
  await setJoinedAt(g1, b, '2026-11-02T00:00:00Z');
  const solo = await makeGroup(db, a, '혼자');
  const g3 = await makeGroup(db, c, '친구');
  await join(a, c, g3);

  const cid = await makeChallenge(db, a, { group_id: g1, goal_value: 4 });
  await joinChallenge(b, cid);
  await joinChallenge(c, cid);
  const soloCid = await makeChallenge(db, a, { group_id: solo });
  const g3Cid = await makeChallenge(db, c, { group_id: g3 });
  await joinChallenge(a, g3Cid);

  const rA1 = await recordAt(db, a, cid, kst('2026-11-22 09:00'));
  const rA2 = await recordAt(db, a, cid, kst('2026-11-23 09:00'));
  const rB = await recordAt(db, b, cid, kst('2026-11-23 09:30'));
  const rSolo = await recordAt(db, a, soloCid, kst('2026-11-23 09:40'));
  const rG3 = await recordAt(db, a, g3Cid, kst('2026-11-23 09:50'));
  await db.setNow(NOW);
  await db.as(a, (q) => q.query('select public.leave_group($1)', [g3]));

  const mid = randomUUID();
  await db.as(a, (q) =>
    q.query(
      `insert into public.messages (id, group_id, sender_id, type, body) values ($1, $2, $3, 'text', '잘 지내?')`,
      [mid, g1, a],
    ),
  );
  const commentByA = await addComment(a, { type: 'record', targetId: rB }, '멋져요');
  await addComment(c, { type: 'record', targetId: rA1 }, '좋아요');
  await addComment(b, reel(a, cid, '2026-11-23'), '하루 영상 좋아요');
  await react(a, { type: 'record', targetId: rB });
  await react(b, reel(a, cid, '2026-11-23'));
  await react(c, { type: 'message', targetId: mid });

  await db.admin.query(
    `insert into public.nudges (from_user_id, to_user_id, challenge_id) values ($1, $2, $3), ($2, $1, $3)`,
    [a, b, cid],
  );
  await db.admin.query(`insert into public.blocks (blocker_id, blocked_id) values ($1, $2), ($3, $1)`, [a, b, c]);
  await db.admin.query(
    `insert into public.reports (reporter_id, target_type, target_id, group_id, reason)
     values ($1, 'record', $2, $3, 'spam'), ($4, 'user', $1, null, 'abuse')`,
    [a, rB, g1, b],
  );
  await db.admin.query(
    `insert into public.care_reminders (group_id, sender_id, receiver_id, message, repeat_interval_min, max_repeats)
     values ($1, $2, $3, '물 마셔요', 5, 3), ($1, $4, $2, '밥 먹어요', 5, 3)`,
    [g1, a, b, c],
  );
  await db.admin.query(
    `insert into public.care_stops (group_id, receiver_id, sender_id) values ($1, $2, $3), ($1, $3, $4)`,
    [g1, b, a, c],
  );
  await db.admin.query(
    `insert into public.push_tokens (token, user_id, platform)
     values ($3, $1, 'ios'), ($4, $2, 'android')`,
    [a, b, `ExponentPushToken[${a}]`, `ExponentPushToken[${b}]`],
  );
  await db.admin.query(`insert into public.group_bans (group_id, user_id, banned_by) values ($1, $2, $3)`, [g3, a, c]);

  return { a, b, c, g1, solo, g3, cid, soloCid, g3Cid, rA1, rA2, rB, rSolo, rG3, mid, commentByA };
}

describe('delete_account_data', () => {
  it('SOC-R13: A 삭제 후 profiles·records·care_reminders·push_tokens·reactions 0행', async () => {
    const w = await world();
    await deleteAccount(w.a);

    expect(await count('public.profiles where id = $1', [w.a])).toBe(0);
    expect(await count('public.records where user_id = $1', [w.a])).toBe(0);
    expect(await count('public.records where id = $1', [w.rB])).toBe(1);
    expect(await count('public.care_reminders where $1 in (sender_id, receiver_id)', [w.a])).toBe(0);
    expect(await count('public.care_stops where $1 in (sender_id, receiver_id)', [w.a])).toBe(0);
    expect(await count('public.care_stops where receiver_id = $1', [w.b])).toBe(0);
    expect(await count('public.push_tokens where user_id = $1', [w.a])).toBe(0);
    expect(await count('public.push_tokens where user_id = $1', [w.b])).toBe(1);
    expect(await count('public.reactions where $1 in (user_id, reel_user_id)', [w.a])).toBe(0);
    expect(await count('public.reactions where user_id = $1', [w.c])).toBe(1);
    expect(await count(`public.comments where target_type = 'day_reel' and reel_user_id = $1`, [w.a])).toBe(0);
  });

  it('SOC-R13: 찌르기·차단(양쪽)·내가 낸 신고·참여·멤버십·내보냄은 지우고 남이 나를 신고한 행은 남김', async () => {
    const w = await world();
    await deleteAccount(w.a);

    expect(await count('public.nudges where $1 in (from_user_id, to_user_id)', [w.a])).toBe(0);
    expect(await count('public.blocks where $1 in (blocker_id, blocked_id)', [w.a])).toBe(0);
    expect(await count('public.reports where reporter_id = $1', [w.a])).toBe(0);
    expect(
      await count(`public.reports where reporter_id = $1 and target_type = 'user' and target_id = $2`, [w.b, w.a]),
    ).toBe(1);
    expect(await count('public.challenge_participants where user_id = $1', [w.a])).toBe(0);
    expect(await count('public.group_members where user_id = $1', [w.a])).toBe(0);
    expect(await count('public.group_bans where user_id = $1', [w.a])).toBe(0);
  });

  it('SOC-R13: A의 messages·comments는 남고 author_deleted true, 본문 그대로', async () => {
    const w = await world();
    await deleteAccount(w.a);

    const m = await db.admin.query<{ sender_id: string | null; author_deleted: boolean; body: string }>(
      'select sender_id, author_deleted, body from public.messages where id = $1',
      [w.mid],
    );
    expect(m.rows).toEqual([{ sender_id: null, author_deleted: true, body: '잘 지내?' }]);
    const cm = await db.admin.query<{ user_id: string | null; author_deleted: boolean; body: string }>(
      'select user_id, author_deleted, body from public.comments where id = $1',
      [w.commentByA],
    );
    expect(cm.rows).toEqual([{ user_id: null, author_deleted: true, body: '멋져요' }]);
    // 남은 멤버는 채팅 조회(view chat_messages)에서 탈퇴 표시를 받는다
    const seen = await db.as(w.b, (q) =>
      q.query<{ author_deleted: boolean }>('select author_deleted from public.chat_messages where id = $1', [w.mid]),
    );
    expect(seen.rows).toEqual([{ author_deleted: true }]);
  });

  it('SOC-R13: 기록 삭제 전에 영상·썸네일 경로가 storage_deletions에 들어감', async () => {
    const w = await world();
    const paths = await recordPaths([w.rA1, w.rA2]);
    await deleteAccount(w.a);

    const rows = await db.admin.query<{ path: string }>(
      `select path from public.storage_deletions where bucket = 'records' and not is_prefix and path = any($1::text[])`,
      [paths],
    );
    expect(rows.rows.map((r) => r.path).sort()).toEqual([...paths].sort());
  });

  it('SOC-R13: 이미 나간 그룹에 남긴 기록과 영상 경로도 지움', async () => {
    const w = await world();
    const paths = await recordPaths([w.rG3]);
    expect(paths).toHaveLength(2);
    await deleteAccount(w.a);

    expect(await count('public.records where id = $1', [w.rG3])).toBe(0);
    expect(
      await count(`public.storage_deletions where bucket = 'records' and not is_prefix and path = any($1::text[])`, [
        paths,
      ]),
    ).toBe(2);
  });

  it('SOC-R13: 아바타 접두사 등록', async () => {
    const w = await world();
    await deleteAccount(w.a);
    expect(
      await count(`public.storage_deletions where bucket = 'avatars' and path = $1 and is_prefix`, [`${w.a}/`]),
    ).toBe(1);
  });

  it("SOC-R13: 혼자인 그룹은 삭제와 '{gid}/' 접두사 등록", async () => {
    const w = await world();
    await deleteAccount(w.a);
    expect(await count('public.groups where id = $1', [w.solo])).toBe(0);
    expect(await count('public.records where id = $1', [w.rSolo])).toBe(0);
    expect(
      await count(`public.storage_deletions where bucket = 'records' and path = $1 and is_prefix`, [`${w.solo}/`]),
    ).toBe(1);
    // 다른 사람이 남은 그룹은 지우지 않는다
    expect(await count('public.groups where id = any($1::uuid[])', [[w.g1, w.g3]])).toBe(2);
  });

  it("GRP-R15: 탈퇴한 owner 그룹에 owner 정확히 1명(joined_at 가장 이른 멤버), '방장이 되었어요' 메시지", async () => {
    const w = await world();
    await deleteAccount(w.a);
    const owners = await db.admin.query<{ user_id: string }>(
      `select user_id::text from public.group_members where group_id = $1 and role = 'owner' and left_at is null`,
      [w.g1],
    );
    expect(owners.rows).toEqual([{ user_id: w.c }]);
    expect(
      await count(`public.messages where group_id = $1 and system_kind = 'notice' and body = $2`, [
        w.g1,
        '씨씨님이 방장이 되었어요',
      ]),
    ).toBe(1);
  });

  it('SOC-R13: A가 만든 챌린지는 남고 created_by null, B의 진행률은 그대로', async () => {
    const w = await world();
    const progressOfB = async () =>
      (
        await db.as(w.b, (q) =>
          q.query<{ user_id: string; days: number; total: string | null }>(
            'select user_id::text, days, total::text from public.challenge_progress($1) where user_id = $2',
            [w.cid, w.b],
          ),
        )
      ).rows;
    const before = await progressOfB();
    expect(before).toHaveLength(1);
    await deleteAccount(w.a);

    const c = await db.admin.query<{ created_by: string | null }>(
      'select created_by from public.challenges where id = $1',
      [w.cid],
    );
    expect(c.rows).toEqual([{ created_by: null }]);
    expect(await progressOfB()).toEqual(before);
  });

  it('SOC-R13: 탈퇴 후 본인 기록의 활동 소식 0행, 이미 나간 그룹 포함', async () => {
    const w = await world();
    const mine = [w.rA1, w.rA2, w.rG3];
    expect(await count(`public.messages where ref_type = 'record' and ref_id = any($1::uuid[])`, [mine])).toBe(3);
    await deleteAccount(w.a);
    expect(await count(`public.messages where ref_type = 'record' and ref_id = any($1::uuid[])`, [mine])).toBe(0);
    expect(await count(`public.messages where ref_type = 'record' and ref_id = $1`, [w.rB])).toBe(1);
  });

  it('SOC-R13: 탈퇴자 이름이 든 notice 메시지는 남음', async () => {
    const w = await world();
    await deleteAccount(w.a);
    expect(
      await count(`public.messages where group_id = $1 and system_kind = 'notice' and body = any($2::text[])`, [
        w.g3,
        ['에이님이 들어왔어요', '에이님이 나갔어요'],
      ]),
    ).toBe(2);
    expect(
      await count(`public.messages where group_id = $1 and system_kind = 'notice' and body = $2`, [
        w.g1,
        '비비님이 들어왔어요',
      ]),
    ).toBe(1);
  });

  it('SOC-R13: delete_account_data 두 번 실행해도 오류 없고 결과 같음', async () => {
    const w = await world();
    const snapshot = async () =>
      (
        await db.admin.query<{ t: string; n: number }>(
          `select 'profiles' as t, count(*)::int as n from public.profiles
           union all select 'records', count(*)::int from public.records
           union all select 'messages', count(*)::int from public.messages
           union all select 'comments', count(*)::int from public.comments
           union all select 'reactions', count(*)::int from public.reactions
           union all select 'group_members', count(*)::int from public.group_members
           union all select 'groups', count(*)::int from public.groups
           union all select 'storage_deletions', count(*)::int from public.storage_deletions
           union all select 'owners', count(*)::int from public.group_members where role = 'owner' and left_at is null`,
        )
      ).rows;
    await deleteAccount(w.a);
    const first = await snapshot();
    await deleteAccount(w.a);
    expect(await snapshot()).toEqual(first);
  });

  it('SOC-R13: authenticated 호출 거부', async () => {
    const w = await world();
    expect(await pgErrorCode(db.as(w.a, (q) => q.query('select public.delete_account_data($1)', [w.a])))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.delete_account_data($1)', [w.a])))).toBe(
      '42501',
    );
    expect(await count('public.profiles where id = $1', [w.a])).toBe(1);
  });

  it('SOC-R13: authenticated는 messages에 author_deleted를 넣을 수 없음(42501)', async () => {
    const w = await world();
    const code = await pgErrorCode(
      db.as(w.b, (q) =>
        q.query(
          `insert into public.messages (id, group_id, sender_id, type, body, author_deleted)
           values ($1, $2, $3, 'text', '가짜 탈퇴', true)`,
          [randomUUID(), w.g1, w.b],
        ),
      ),
    );
    expect(code).toBe('42501');
  });

  it('SOC-R2: 작성자가 없는(user_id null) 댓글 delete_comment는 not_author', async () => {
    const w = await world();
    await deleteAccount(w.a);
    await expectPgError(
      db.as(w.b, (q) => q.query('select public.delete_comment($1)', [w.commentByA])),
      'not_author',
    );
    expect(await count('public.comments where id = $1 and deleted_at is null', [w.commentByA])).toBe(1);
  });
});

describe('delete_record 하루 영상 정리', () => {
  async function reelWorld() {
    await db.setNow(NOW);
    const a = await db.createUser({ nickname: '에이', onboarded: true });
    const b = await db.createUser({ nickname: '비비', onboarded: true });
    const gid = await makeGroup(db, a);
    await join(b, a, gid);
    const cid = await makeChallenge(db, a, { group_id: gid });
    await joinChallenge(b, cid);
    const r1 = await recordAt(db, a, cid, kst('2026-11-23 09:00'));
    const r2 = await recordAt(db, a, cid, kst('2026-11-23 10:00'));
    const rOther = await recordAt(db, b, cid, kst('2026-11-23 10:30'));
    await db.setNow(NOW);
    await addComment(b, reel(a, cid, '2026-11-23'), '오늘 영상 좋아요');
    await react(b, reel(a, cid, '2026-11-23'));
    await addComment(a, reel(b, cid, '2026-11-23'), '너도 좋아');
    await react(a, reel(b, cid, '2026-11-23'));
    return { a, b, cid, r1, r2, rOther };
  }

  const reelRows = async (user: string, cid: string) =>
    (await count(
      `public.comments where target_type = 'day_reel' and reel_user_id = $1 and reel_challenge_id = $2 and reel_day_key = '2026-11-23'`,
      [user, cid],
    )) +
    (await count(
      `public.reactions where target_type = 'day_reel' and reel_user_id = $1 and reel_challenge_id = $2 and reel_day_key = '2026-11-23'`,
      [user, cid],
    ));

  it('REC-R12: 그날 기록이 남아 있으면 하루 영상 댓글·리액션 그대로', async () => {
    const w = await reelWorld();
    await deleteRecord(w.a, w.r1);
    expect(await reelRows(w.a, w.cid)).toBe(2);
  });

  it('REC-R12: 그날 마지막 기록을 지우면 하루 영상 댓글·리액션 0행', async () => {
    const w = await reelWorld();
    await deleteRecord(w.a, w.r1);
    await deleteRecord(w.a, w.r2);
    expect(await reelRows(w.a, w.cid)).toBe(0);
  });

  it('REC-R12: 내 그날 마지막 기록을 지워도 같은 날 다른 사람 하루 영상의 댓글·리액션은 그대로', async () => {
    const w = await reelWorld();
    await deleteRecord(w.a, w.r1);
    await deleteRecord(w.a, w.r2);
    expect(await reelRows(w.b, w.cid)).toBe(2);
    expect(await count('public.records where id = $1', [w.rOther])).toBe(1);
  });

  it('REC-R12: 남의 기록은 여전히 not_allowed이고 하루 영상 댓글·리액션도 그대로', async () => {
    const w = await reelWorld();
    await expectPgError(deleteRecord(w.b, w.r1), 'not_allowed');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.delete_record($1)', [w.r1])))).toBe('42501');
    expect(await count('public.records where id = $1', [w.r1])).toBe(1);
    expect(await reelRows(w.a, w.cid)).toBe(2);
  });
});

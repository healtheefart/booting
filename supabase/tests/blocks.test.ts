/**
 * 차단(08-social, M5 Task 5, ADR-0013). SOC-R4, R6, R10, R12
 * 차단은 한 방향이다. 차단한 사람의 조회(RLS·RPC)에서만 상대를 거르고, 차단당한 사람과 제3자의 결과는 그대로다.
 * 푸시는 받는 사람을 정하는 SQL(채팅·활동 소식 트리거, send_nudge, care_blocked)에서 거른다.
 * 시각은 2026-11-23 12:00 KST 기준으로 고정한다(기본 챌린지 기간 11/01~12/31 안).
 */
import { randomUUID } from 'node:crypto';

import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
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

const NOW = kst('2026-11-23 12:00');
const TODAY = '2026-11-23';
const plusMinutes = (iso: string, min: number) => new Date(Date.parse(iso) + min * 60_000).toISOString();

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });
const join = (uid: string, cid: string) => db.as(uid, (q) => q.query('select public.join_challenge($1)', [cid]));
const block = (uid: string | null, target: string) =>
  db.as(uid, (q) => q.query('select public.block_user($1)', [target]));
const unblock = (uid: string, target: string) => db.as(uid, (q) => q.query('select public.unblock_user($1)', [target]));

/** a(차단하는 사람, 방장)·b(차단당하는 사람)·c(제3자)가 모두 참여한 챌린지. b와 c는 오늘 기록이 1개씩 있다 */
async function setup() {
  await db.setNow(NOW);
  const a = await onboarded('차단한이');
  const b = await onboarded('차단된이');
  const c = await onboarded('제3자');
  const gid = await db.seedGroup(a, [b, c], '우리집');
  const cid = await makeChallenge(db, a, { group_id: gid, title: '헬스 30일' });
  await join(b, cid);
  await join(c, cid);
  const rb = await recordAt(db, b, cid, kst('2026-11-23 09:00'));
  const rc = await recordAt(db, c, cid, kst('2026-11-23 09:30'));
  await db.setNow(NOW);
  return { a, b, c, gid, cid, rb, rc };
}

const recordsOf = async (viewer: string, cid: string) =>
  (
    await db.as(viewer, (q) =>
      q.query<{ user_id: string; id: string }>(
        'select user_id::text as user_id, id::text as id from public.records where challenge_id = $1 order by id',
        [cid],
      ),
    )
  ).rows;

const reelCount = async (viewer: string, cid: string, owner: string) =>
  (
    await db.as(viewer, (q) =>
      q.query<{ n: number }>('select count(*)::int as n from public.day_reel($1, $2, $3::date)', [cid, owner, TODAY]),
    )
  ).rows[0]!.n;

const progressOf = async (viewer: string, cid: string) =>
  (
    await db.as(viewer, (q) =>
      q.query<{ user_id: string; days: number }>(
        'select user_id::text as user_id, days from public.challenge_progress($1) order by user_id',
        [cid],
      ),
    )
  ).rows;

const sendText = (uid: string, gid: string, body: string, id: string = randomUUID()) =>
  db
    .as(uid, (q) =>
      q.query(`insert into public.messages (id, group_id, sender_id, type, body) values ($1, $2, $3, 'text', $4)`, [
        id,
        gid,
        uid,
        body,
      ]),
    )
    .then(() => id);

type ChatRow = { id: string; sender_id: string | null; type: string; is_blocked_sender: boolean };
const chatOf = async (viewer: string, gid: string) =>
  (
    await db.as(viewer, (q) =>
      q.query<ChatRow>(
        `select id::text as id, sender_id::text as sender_id, type, is_blocked_sender
           from public.chat_messages where group_id = $1 order by created_at, id`,
        [gid],
      ),
    )
  ).rows;

describe('기록·하루 영상·진행률(SOC-R6, R12)', () => {
  it('SOC-R6: 차단 후 차단한 사람의 records·day_reel에서 상대 기록 0행, 해제 후 다시 보임', async () => {
    const { a, b, cid } = await setup();
    expect((await recordsOf(a, cid)).filter((r) => r.user_id === b)).toHaveLength(1);
    expect(await reelCount(a, cid, b)).toBe(1);

    await block(a, b);
    expect((await recordsOf(a, cid)).filter((r) => r.user_id === b)).toHaveLength(0);
    expect(await reelCount(a, cid, b)).toBe(0);

    await unblock(a, b);
    expect((await recordsOf(a, cid)).filter((r) => r.user_id === b)).toHaveLength(1);
    expect(await reelCount(a, cid, b)).toBe(1);
  });

  it('SOC-R12: 차단한 사람의 challenge_progress에서 상대 행이 빠짐', async () => {
    const { a, b, c, cid } = await setup();
    expect((await progressOf(a, cid)).map((r) => r.user_id).sort()).toEqual([a, b, c].sort());
    await block(a, b);
    expect((await progressOf(a, cid)).map((r) => r.user_id).sort()).toEqual([a, c].sort());
  });

  it('SOC-R12: 차단당한 사람과 제3자의 records·challenge_progress 결과 변화 없음', async () => {
    const { a, b, c, cid } = await setup();
    const before = {
      bRecords: await recordsOf(b, cid),
      cRecords: await recordsOf(c, cid),
      bProgress: await progressOf(b, cid),
      cProgress: await progressOf(c, cid),
      bReel: await reelCount(b, cid, b),
      cReel: await reelCount(c, cid, b),
    };
    await block(a, b);
    expect({
      bRecords: await recordsOf(b, cid),
      cRecords: await recordsOf(c, cid),
      bProgress: await progressOf(b, cid),
      cProgress: await progressOf(c, cid),
      bReel: await reelCount(b, cid, b),
      cReel: await reelCount(c, cid, b),
    }).toEqual(before);
  });
});

describe('채팅(SOC-R12, R4)', () => {
  it('SOC-R12: chat_messages에서 상대 메시지가 is_blocked_sender true로 남음, 차단당한 쪽은 모두 false', async () => {
    const { a, b, c, gid } = await setup();
    await block(a, b);
    const mb = await sendText(b, gid, '안녕');
    const ma = await sendText(a, gid, '반가워');

    const seenByA = await chatOf(a, gid);
    const seenByB = await chatOf(b, gid);
    const seenByC = await chatOf(c, gid);
    // 행은 빠지지 않는다(대화 순서 유지)
    expect(seenByA.map((r) => r.id)).toEqual(seenByB.map((r) => r.id));
    expect(seenByA.find((r) => r.id === mb)!.is_blocked_sender).toBe(true);
    expect(seenByA.find((r) => r.id === ma)!.is_blocked_sender).toBe(false);
    // b의 기록을 알리는 활동 소식도 b의 메시지로 접는다
    const activity = await db.admin.query<{ id: string }>(
      `select m.id::text as id from public.messages m join public.records r on r.id = m.ref_id
        where m.group_id = $1 and m.system_kind = 'activity' and r.user_id = $2`,
      [gid, b],
    );
    expect(activity.rows).toHaveLength(1);
    expect(seenByA.find((r) => r.id === activity.rows[0]!.id)!.is_blocked_sender).toBe(true);
    // 차단당한 사람·제3자 화면은 그대로
    expect(seenByB.every((r) => !r.is_blocked_sender)).toBe(true);
    expect(seenByC.every((r) => !r.is_blocked_sender)).toBe(true);
  });

  it('SOC-R4: 다른 그룹 사용자는 chat_messages 0행', async () => {
    const { b, gid } = await setup();
    await sendText(b, gid, '안녕');
    const outsider = await onboarded();
    await db.seedGroup(outsider, []);
    expect(await chatOf(outsider, gid)).toEqual([]);
  });
});

describe('댓글(SOC-R12)', () => {
  it('SOC-R12: 차단한 사람의 comments에서 상대 댓글 0행', async () => {
    const { a, b, c, rc } = await setup();
    await db.as(b, (q) => q.query("select public.add_comment(null, 'record', $1, null, null, null, '좋아요')", [rc]));
    const commentsOfB = (viewer: string) =>
      db
        .as(viewer, (q) =>
          q.query<{ n: number }>('select count(*)::int as n from public.comments where user_id = $1', [b]),
        )
        .then((r) => r.rows[0]!.n);
    expect(await commentsOfB(a)).toBe(1);
    await block(a, b);
    expect(await commentsOfB(a)).toBe(0);
    expect(await commentsOfB(c)).toBe(1);
    expect(await commentsOfB(b)).toBe(1);
  });
});

describe('blocks 표와 RPC(SOC-R6)', () => {
  it('SOC-R6: blocks는 본인 행만 select, 남의 차단 목록 0행', async () => {
    const { a, b, c } = await setup();
    await block(a, b);
    await block(c, b);
    const rowsOf = async (uid: string) =>
      (
        await db.as(uid, (q) =>
          q.query<{ blocker_id: string; blocked_id: string }>(
            'select blocker_id::text as blocker_id, blocked_id::text as blocked_id from public.blocks',
          ),
        )
      ).rows;
    expect(await rowsOf(a)).toEqual([{ blocker_id: a, blocked_id: b }]);
    expect(await rowsOf(b)).toEqual([]);
    // 앱은 표에 직접 넣지 못한다(RPC만)
    expect(
      await pgErrorCode(
        db.as(b, (q) => q.query('insert into public.blocks (blocker_id, blocked_id) values ($1, $2)', [b, a])),
      ),
    ).toBe('42501');
  });

  it('SOC-R6: 자기 자신 차단 거부', async () => {
    const { a } = await setup();
    await expectPgError(block(a, a), 'block_self');
  });

  it('SOC-R6: 같은 그룹이었던 적 없는 사용자 block_user는 not_member', async () => {
    const { a } = await setup();
    const stranger = await onboarded();
    await expectPgError(block(a, stranger), 'not_member');
    // anon은 실행 권한이 없다
    expect(await pgErrorCode(block(null, stranger))).toBe('42501');
  });

  it('SOC-R6: 같은 사람을 두 번 차단해도 1행', async () => {
    const { a, b } = await setup();
    await block(a, b);
    await block(a, b);
    const n = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.blocks where blocker_id = $1 and blocked_id = $2',
      [a, b],
    );
    expect(n.rows[0]!.n).toBe(1);
  });

  it('SOC-R6: my_blocks는 내 차단 목록만 돌려줌', async () => {
    const { a, b, c } = await setup();
    await block(a, b);
    await block(c, a);
    const mine = await db.as(a, (q) =>
      q.query<{ user_id: string; nickname: string }>(
        'select user_id::text as user_id, nickname from public.my_blocks()',
      ),
    );
    expect(mine.rows).toEqual([{ user_id: b, nickname: '차단된이' }]);
    const ofB = await db.as(b, (q) => q.query('select * from public.my_blocks()'));
    expect(ofB.rows).toEqual([]);
  });

  it('SOC-R4: 다른 그룹 기록에 is_blocked_record_owner는 false', async () => {
    const { a, b, gid, rb } = await setup();
    await block(a, b);
    // b가 a 없는 다른 그룹에서 남긴 기록
    const other = await onboarded();
    const gid2 = await db.seedGroup(other, [b]);
    const cid2 = await makeChallenge(db, other, { group_id: gid2 });
    await join(b, cid2);
    const rid2 = await recordAt(db, b, cid2, kst('2026-11-23 10:00'));
    await db.setNow(NOW);
    const check = (rid: string) =>
      db
        .as(a, (q) => q.query<{ v: boolean }>('select public.is_blocked_record_owner($1) as v', [rid]))
        .then((r) => r.rows[0]!.v);
    expect(gid2).not.toBe(gid);
    expect(await check(rid2)).toBe(false);
    // 같은 그룹 기록은 그대로 true
    expect(await check(rb)).toBe(true);
  });

  it('SOC-R12: authenticated는 has_blocked를 실행할 수 없음', async () => {
    const { a, b } = await setup();
    expect(await pgErrorCode(db.as(a, (q) => q.query('select public.has_blocked($1, $2)', [a, b])))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.has_blocked($1, $2)', [a, b])))).toBe('42501');
  });
});

describe('푸시(SOC-R6, R10, R12)', () => {
  it('SOC-R6: 받는 사람이 보낸 사람을 차단했으면 chat·activity push_outbox 행을 만들지 않음', async () => {
    const { a, b, c, gid, cid } = await setup();
    await block(a, b);
    const mid = await sendText(b, gid, '안녕');
    const chatTo = async (uid: string) =>
      (await db.outbox({ userId: uid })).filter((r) => r.kind === 'chat' && r.message_id === mid);
    expect(await chatTo(a)).toHaveLength(0);
    expect(await chatTo(c)).toHaveLength(1);

    // 차단 전 setup에서 b가 남긴 기록 소식은 a에게도 갔다. 차단 뒤 새 기록 소식만 본다.
    const rid = await recordAt(db, b, cid, kst('2026-11-23 11:00'));
    const msg = await db.admin.query<{ id: string }>(
      `select id::text as id from public.messages where ref_type = 'record' and ref_id = $1`,
      [rid],
    );
    const activityTo = async (uid: string) =>
      (await db.outbox({ userId: uid })).filter((r) => r.kind === 'activity' && r.message_id === msg.rows[0]!.id);
    expect(await activityTo(a)).toHaveLength(0);
    expect(await activityTo(c)).toHaveLength(1);
  });

  it('SOC-R12: 차단당한 사람의 send_nudge는 오류 없이 끝나고 push_outbox 0행', async () => {
    const { a, b, gid, cid } = await setup();
    await block(a, b);
    await db.as(b, (q) => q.query('select public.send_nudge($1, $2)', [cid, a]));
    const nudges = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.nudges where from_user_id = $1 and to_user_id = $2',
      [b, a],
    );
    expect(nudges.rows[0]!.n).toBe(1);
    expect((await db.outbox({ userId: a, groupId: gid })).filter((r) => r.kind === 'nudge')).toHaveLength(0);
  });

  it('SOC-R12: 차단당한 사람이 1시간 안에 다시 찌르면 차단 전과 같이 nudge_cooldown', async () => {
    const { a, b, cid } = await setup();
    await block(a, b);
    await db.as(b, (q) => q.query('select public.send_nudge($1, $2)', [cid, a]));
    await db.setNow(plusMinutes(NOW, 30));
    let err: { message?: string; detail?: string } | undefined;
    try {
      await db.as(b, (q) => q.query('select public.send_nudge($1, $2)', [cid, a]));
    } catch (e) {
      err = e as { message?: string; detail?: string };
    }
    expect({ message: err?.message, detail: err?.detail }).toEqual({ message: 'nudge_cooldown', detail: '1800' });
  });

  it('SOC-R12: 차단당한 사람의 nudge_targets 결과가 차단 전과 같음', async () => {
    const { a, b, cid } = await setup();
    const targets = () =>
      db
        .as(b, (q) =>
          q.query(
            `select user_id::text as user_id, recorded_today, cooldown_until::text as cooldown_until
               from public.nudge_targets($1) order by user_id`,
            [cid],
          ),
        )
        .then((r) => r.rows);
    const before = await targets();
    await block(a, b);
    expect(await targets()).toEqual(before);
    await db.as(b, (q) => q.query('select public.send_nudge($1, $2)', [cid, a]));
    const afterNudge = await targets();
    await unblock(a, b);
    expect(await targets()).toEqual(afterNudge);
  });

  it('SOC-R12: 차단 후 보호자의 care_list 상태가 차단 없을 때와 같음', async () => {
    const T0 = '2026-11-24T00:00:00.000Z';
    await db.setNow(T0);
    const pair = async () => {
      const mom = await onboarded('엄마');
      const kid = await onboarded('다은');
      const gid = await db.seedGroup(mom, [kid]);
      return { mom, kid, gid };
    };
    const blocked = await pair();
    const plain = await pair();
    // 받는 사람이 보호자를 차단했다
    await block(blocked.kid, blocked.mom);

    const send = (p: { mom: string; kid: string; gid: string }) =>
      db.as(p.mom, (q) => q.query(`select public.send_care($1, $2, '약 드세요', null, 10, 3)`, [p.gid, p.kid]));
    await send(blocked);
    await send(plain);

    type Item = { status: string; sent_count: number; acknowledged_at: string | null };
    const list = (p: { mom: string; gid: string }) =>
      db
        .as(p.mom, (q) =>
          q.query<Item>(
            'select status, sent_count, acknowledged_at::text as acknowledged_at from public.care_list($1)',
            [p.gid],
          ),
        )
        .then((r) => r.rows);
    const tick = () => db.asService((q) => q.query('select public.care_tick()'));

    for (const m of [0, 10, 20, 30]) {
      await db.setNow(plusMinutes(T0, m));
      await tick();
      expect(await list(blocked)).toEqual(await list(plain));
    }
    expect(await list(blocked)).toEqual([{ status: 'missed', sent_count: 3, acknowledged_at: null }]);
    // 받는 사람에게는 차단한 보호자의 챙겨주기 푸시가 가지 않는다
    expect((await db.outbox({ userId: blocked.kid })).filter((r) => r.kind === 'care_reminder')).toHaveLength(0);
    expect((await db.outbox({ userId: plain.kid })).filter((r) => r.kind === 'care_reminder')).toHaveLength(3);
    // 보호자 통보(미확인)는 차단 없을 때와 같다
    const statusKinds = async (uid: string) =>
      (await db.outbox({ userId: uid })).filter((r) => r.kind === 'care_status').map((r) => r.body);
    expect(await statusKinds(blocked.mom)).toEqual(await statusKinds(plain.mom));
  });
});

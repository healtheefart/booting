import { randomUUID } from 'node:crypto';
import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt } from './helpers/fixtures';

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

/** 대상: record·message는 targetId, day_reel은 (reelUser, reelChallenge, reelDay) */
type Target = {
  type: string;
  targetId?: string | null;
  reelUser?: string | null;
  reelChallenge?: string | null;
  reelDay?: string | null;
};

const targetArgs = (t: Target) => [
  t.type,
  t.targetId ?? null,
  t.reelUser ?? null,
  t.reelChallenge ?? null,
  t.reelDay ?? null,
];

const toggle = async (uid: string | null, t: Target, kind: string) =>
  (
    await db.as(uid, (q) =>
      q.query<{ on: boolean }>('select public.toggle_reaction($1, $2, $3, $4, $5::date, $6) as on', [
        ...targetArgs(t),
        kind,
      ]),
    )
  ).rows[0]!.on;

const addComment = async (uid: string | null, id: string | null, t: Target, body: string) =>
  (
    await db.as(uid, (q) =>
      q.query<{ id: string }>('select public.add_comment($1, $2, $3, $4, $5, $6::date, $7)::text as id', [
        id,
        ...targetArgs(t),
        body,
      ]),
    )
  ).rows[0]!.id;

const deleteComment = (uid: string | null, id: string) =>
  db.as(uid, (q) => q.query('select public.delete_comment($1)', [id]));

const adminCount = async (table: string, where = 'true', params: unknown[] = []) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from public.${table} where ${where}`, params))
    .rows[0]!.n;

const visible = async (uid: string, table: string, where = 'true', params: unknown[] = []) =>
  (
    await db.as(uid, (q) =>
      q.query<{ id: string }>(
        `select id::text as id from public.${table} where ${where} order by created_at, id`,
        params,
      ),
    )
  ).rows.map((r) => r.id);

async function setup() {
  await db.setNow(kst('2026-11-20 12:00'));
  const owner = await db.createUser({ onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid });
  const other = await makeChallenge(db, owner, { group_id: gid, title: '다른 챌린지' });
  const m = await addMember(db, gid, owner);
  for (const c of [cid, other]) await db.as(m, (q) => q.query('select public.join_challenge($1)', [c]));
  const rid = await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
  await recordAt(db, owner, cid, kst('2026-11-22 09:00'));
  await recordAt(db, owner, other, kst('2026-11-21 10:00'));
  const msg = await db.admin.query<{ id: string }>(
    `insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', '안녕') returning id::text as id`,
    [gid, owner],
  );
  const outsider = await db.createUser({ onboarded: true });
  await makeGroup(db, outsider, '남의 집');
  return { owner, gid, cid, other, m, rid, mid: msg.rows[0]!.id, outsider };
}

describe('reactions', () => {
  it('SOC-R1: 같은 대상·종류 두 번 누르면 true 뒤 false, 행 0', async () => {
    const { m, rid } = await setup();
    const t = { type: 'record', targetId: rid };
    expect(await toggle(m, t, 'heart')).toBe(true);
    expect(await adminCount('reactions', 'record_id = $1', [rid])).toBe(1);
    expect(await toggle(m, t, 'heart')).toBe(false);
    expect(await adminCount('reactions', 'record_id = $1', [rid])).toBe(0);
  });

  it('SOC-R1: 한 사람이 한 대상에 heart·fire 두 종류', async () => {
    const { m, mid } = await setup();
    const t = { type: 'message', targetId: mid };
    expect(await toggle(m, t, 'heart')).toBe(true);
    expect(await toggle(m, t, 'fire')).toBe(true);
    const kinds = await db.admin.query<{ kind: string }>(
      'select kind from public.reactions where message_id = $1 order by kind',
      [mid],
    );
    expect(kinds.rows.map((r) => r.kind)).toEqual(['fire', 'heart']);
  });

  it("SOC-R1: 'smile' 은 invalid_reaction", async () => {
    const { m, rid } = await setup();
    await expectPgError(toggle(m, { type: 'record', targetId: rid }, 'smile'), 'invalid_reaction');
    expect(await adminCount('reactions', 'record_id = $1', [rid])).toBe(0);
  });

  it('SOC-R1: day_reel 대상은 (user, challenge, day_key)로 구분', async () => {
    const { owner, cid, other, m } = await setup();
    await toggle(m, { type: 'day_reel', reelUser: owner, reelChallenge: cid, reelDay: '2026-11-21' }, 'clap');
    await toggle(m, { type: 'day_reel', reelUser: owner, reelChallenge: cid, reelDay: '2026-11-22' }, 'clap');
    await toggle(m, { type: 'day_reel', reelUser: owner, reelChallenge: other, reelDay: '2026-11-21' }, 'clap');
    expect(await adminCount('reactions', "target_type = 'day_reel' and reel_user_id = $1", [owner])).toBe(3);
  });

  it('SOC-R1: 기록 없는 날의 day_reel 대상은 invalid_target', async () => {
    const { owner, cid, m } = await setup();
    await expectPgError(
      toggle(m, { type: 'day_reel', reelUser: owner, reelChallenge: cid, reelDay: '2026-11-23' }, 'clap'),
      'invalid_target',
    );
    await expectPgError(
      addComment(m, randomUUID(), { type: 'day_reel', reelUser: m, reelChallenge: cid, reelDay: '2026-11-21' }, '좋아'),
      'invalid_target',
    );
  });

  it('SOC-R1: target_type과 맞지 않는 컬럼 조합은 invalid_target', async () => {
    const { owner, gid, cid, m, rid, mid } = await setup();
    await expectPgError(toggle(m, { type: 'record', targetId: null }, 'heart'), 'invalid_target');
    await expectPgError(
      toggle(m, { type: 'record', targetId: rid, reelUser: owner, reelChallenge: cid, reelDay: '2026-11-21' }, 'heart'),
      'invalid_target',
    );
    await expectPgError(toggle(m, { type: 'record', targetId: mid }, 'heart'), 'invalid_target');
    await expectPgError(
      toggle(
        m,
        { type: 'day_reel', targetId: rid, reelUser: owner, reelChallenge: cid, reelDay: '2026-11-21' },
        'heart',
      ),
      'invalid_target',
    );
    await expectPgError(toggle(m, { type: 'chat', targetId: mid }, 'heart'), 'invalid_target');
    await expectPgError(addComment(m, randomUUID(), { type: 'message', targetId: null }, '좋아'), 'invalid_target');
    expect(await adminCount('reactions', 'group_id = $1', [gid])).toBe(0);
  });
});

describe('comments', () => {
  it('SOC-R2: 댓글 저장 후 같은 그룹 멤버가 select', async () => {
    const { owner, cid, m, rid } = await setup();
    const id = randomUUID();
    expect(await addComment(m, id, { type: 'record', targetId: rid }, '  멋져요  ')).toBe(id);
    const reel = await addComment(
      m,
      randomUUID(),
      { type: 'day_reel', reelUser: owner, reelChallenge: cid, reelDay: '2026-11-21' },
      '하루 영상 좋아',
    );
    const rows = await db.as(owner, (q) =>
      q.query<{ id: string; body: string; user_id: string }>(
        'select id::text as id, body, user_id::text as user_id from public.comments where id = $1',
        [id],
      ),
    );
    expect(rows.rows).toEqual([{ id, body: '멋져요', user_id: m }]);
    expect(await visible(owner, 'comments', 'id = $1', [reel])).toEqual([reel]);
  });

  it('SOC-R2: 공백만·301자는 invalid_comment, 300자 허용', async () => {
    const { m, rid } = await setup();
    const t = { type: 'record', targetId: rid };
    await expectPgError(addComment(m, randomUUID(), t, '   '), 'invalid_comment');
    await expectPgError(addComment(m, randomUUID(), t, '가'.repeat(301)), 'invalid_comment');
    const id = await addComment(m, randomUUID(), t, '가'.repeat(300));
    expect(await adminCount('comments', 'record_id = $1', [rid])).toBe(1);
    expect(await adminCount('comments', 'id = $1 and char_length(body) = 300', [id])).toBe(1);
  });

  it('SOC-R2: 줄바꿈·탭·전각 공백만 있는 댓글은 invalid_comment', async () => {
    const { m, rid } = await setup();
    const t = { type: 'record', targetId: rid };
    for (const body of ['\n\n', '\t', '\u3000', '\u00a0', ' \r\n\t\u3000\u00a0 ']) {
      await expectPgError(addComment(m, randomUUID(), t, body), 'invalid_comment');
    }
    expect(await adminCount('comments', 'record_id = $1', [rid])).toBe(0);
    const id = await addComment(m, randomUUID(), t, '\n\u3000멋져요\t\u00a0');
    expect(await adminCount('comments', 'id = $1 and body = $2', [id, '멋져요'])).toBe(1);
  });

  it('SOC-R2: 같은 p_id 두 번이면 1행', async () => {
    const { m, rid } = await setup();
    const id = randomUUID();
    const t = { type: 'record', targetId: rid };
    expect(await addComment(m, id, t, '첫 번째')).toBe(id);
    expect(await addComment(m, id, t, '첫 번째')).toBe(id);
    expect(await adminCount('comments', 'record_id = $1', [rid])).toBe(1);
  });

  it('SOC-R2: update 0행(정책 없음)', async () => {
    const { m, rid } = await setup();
    const id = await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '원래 글');
    const upd = await db.as(m, (q) => q.query(`update public.comments set body = '고친 글' where id = $1`, [id]));
    expect(upd.affectedRows).toBe(0);
    const del = await db.as(m, (q) => q.query('delete from public.comments where id = $1', [id]));
    expect(del.affectedRows).toBe(0);
    expect(await adminCount('comments', `id = $1 and body = '원래 글'`, [id])).toBe(1);
  });

  it('SOC-R2: 남의 댓글 delete_comment는 not_author', async () => {
    const { owner, m, rid } = await setup();
    const id = await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '내 글');
    await expectPgError(deleteComment(owner, id), 'not_author');
    expect(await adminCount('comments', 'id = $1 and deleted_at is null', [id])).toBe(1);
  });

  it('SOC-R2: 내 댓글 삭제 후 select에서 빠짐', async () => {
    const { owner, m, mid } = await setup();
    const id = await addComment(m, randomUUID(), { type: 'message', targetId: mid }, '지울 글');
    expect(await visible(owner, 'comments', 'id = $1', [id])).toEqual([id]);
    await deleteComment(m, id);
    expect(await visible(owner, 'comments', 'id = $1', [id])).toEqual([]);
    expect(await visible(m, 'comments', 'id = $1', [id])).toEqual([]);
    expect(await adminCount('comments', 'id = $1 and deleted_at is not null', [id])).toBe(1);
  });

  it('SOC-R2: 남의 댓글 id로 add_comment하면 그 댓글은 바뀌지 않음', async () => {
    const { owner, gid, m, rid, mid } = await setup();
    const id = await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '원래 글');
    // 다른 작성자, 같은 대상
    await expectPgError(addComment(owner, id, { type: 'record', targetId: rid }, '덮어쓰기'), 'invalid_comment');
    // 같은 작성자, 다른 대상
    await expectPgError(addComment(m, id, { type: 'message', targetId: mid }, '원래 글'), 'invalid_comment');
    const row = await db.admin.query<{ body: string; user_id: string; record_id: string; message_id: string | null }>(
      'select body, user_id::text as user_id, record_id::text as record_id, message_id::text as message_id from public.comments where id = $1',
      [id],
    );
    expect(row.rows).toEqual([{ body: '원래 글', user_id: m, record_id: rid, message_id: null }]);
    expect(await adminCount('comments', 'group_id = $1', [gid])).toBe(1);
  });

  it('SOC-R2: 작성자가 없는(user_id null) 댓글 delete_comment는 not_author', async () => {
    const { owner, m, rid } = await setup();
    const id = await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '주인 없는 글');
    await db.admin.query('update public.comments set user_id = null where id = $1', [id]);
    await expectPgError(deleteComment(owner, id), 'not_author');
    expect(await adminCount('comments', 'id = $1 and deleted_at is null', [id])).toBe(1);
  });
});

describe('그룹 범위', () => {
  it('SOC-R4: 다른 그룹 사용자는 reactions·comments select 0행', async () => {
    const { m, rid, outsider } = await setup();
    await toggle(m, { type: 'record', targetId: rid }, 'heart');
    await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '안녕');
    expect(await visible(m, 'reactions')).toHaveLength(1);
    expect(await visible(outsider, 'reactions')).toEqual([]);
    expect(await visible(outsider, 'comments')).toEqual([]);
  });

  it('SOC-R4: 다른 그룹 대상에 toggle_reaction·add_comment는 not_member', async () => {
    const { owner, gid, cid, rid, mid, outsider } = await setup();
    await expectPgError(toggle(outsider, { type: 'record', targetId: rid }, 'heart'), 'not_member');
    await expectPgError(toggle(outsider, { type: 'message', targetId: mid }, 'heart'), 'not_member');
    await expectPgError(
      toggle(outsider, { type: 'day_reel', reelUser: owner, reelChallenge: cid, reelDay: '2026-11-21' }, 'heart'),
      'not_member',
    );
    await expectPgError(addComment(outsider, randomUUID(), { type: 'record', targetId: rid }, '안녕'), 'not_member');
    expect(await adminCount('reactions', 'group_id = $1', [gid])).toBe(0);
    expect(await adminCount('comments', 'group_id = $1', [gid])).toBe(0);
  });

  it('SOC-R4: 나간 멤버는 새로 남길 수 없고 남긴 것은 남음', async () => {
    const { owner, gid, m, rid, mid } = await setup();
    await toggle(m, { type: 'record', targetId: rid }, 'heart');
    const cmt = await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '잘 있어요');
    await db.as(m, (q) => q.query('select public.leave_group($1)', [gid]));
    await expectPgError(toggle(m, { type: 'message', targetId: mid }, 'heart'), 'not_member');
    await expectPgError(toggle(m, { type: 'record', targetId: rid }, 'heart'), 'not_member');
    await expectPgError(addComment(m, randomUUID(), { type: 'record', targetId: rid }, '또 왔어요'), 'not_member');
    expect(await visible(owner, 'reactions', 'record_id = $1', [rid])).toHaveLength(1);
    expect(await visible(owner, 'comments', 'record_id = $1', [rid])).toEqual([cmt]);
  });

  it('SOC-R4: 직접 insert는 RLS로 거부', async () => {
    const { gid, m, rid } = await setup();
    const reactionSql = `insert into public.reactions (target_type, record_id, group_id, user_id, kind)
                         values ('record', '${rid}', '${gid}', '${m}', 'heart')`;
    const commentSql = `insert into public.comments (id, target_type, record_id, group_id, user_id, body)
                        values ('${randomUUID()}', 'record', '${rid}', '${gid}', '${m}', '직접')`;
    expect(await pgErrorCode(db.as(m, (q) => q.query(reactionSql)))).toBe('42501');
    expect(await pgErrorCode(db.as(m, (q) => q.query(commentSql)))).toBe('42501');
    expect(await adminCount('reactions', 'group_id = $1', [gid])).toBe(0);
    expect(await adminCount('comments', 'group_id = $1', [gid])).toBe(0);
  });

  it('SOC-R4: anon은 toggle_reaction·add_comment·delete_comment를 부를 수 없음', async () => {
    const { m, rid } = await setup();
    const id = await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '안녕');
    expect(await pgErrorCode(toggle(null, { type: 'record', targetId: rid }, 'heart'))).toBe('42501');
    expect(await pgErrorCode(addComment(null, randomUUID(), { type: 'record', targetId: rid }, '안녕'))).toBe('42501');
    expect(await pgErrorCode(deleteComment(null, id))).toBe('42501');
  });

  it('REC-R12 대비: 기록을 지우면(admin delete) 그 기록의 리액션·댓글도 지워짐', async () => {
    const { owner, m, rid } = await setup();
    await toggle(m, { type: 'record', targetId: rid }, 'heart');
    await toggle(owner, { type: 'record', targetId: rid }, 'fire');
    await addComment(m, randomUUID(), { type: 'record', targetId: rid }, '안녕');
    await db.admin.query('delete from public.records where id = $1', [rid]);
    expect(await adminCount('reactions', 'record_id = $1', [rid])).toBe(0);
    expect(await adminCount('comments', 'record_id = $1', [rid])).toBe(0);
  });
});

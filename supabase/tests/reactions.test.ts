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
      toggle(m, { type: 'day_reel', reelUser: m, reelChallenge: cid, reelDay: '2026-11-21' }, 'clap'),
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
    await expectPgError(toggle(m, { type: 'message', targetId: null }, 'heart'), 'invalid_target');
    expect(await adminCount('reactions', 'group_id = $1', [gid])).toBe(0);
  });
});

describe('그룹 범위', () => {
  it('SOC-R4: 다른 그룹 사용자는 reactions select 0행', async () => {
    const { m, rid, outsider } = await setup();
    await toggle(m, { type: 'record', targetId: rid }, 'heart');
    expect(await visible(m, 'reactions')).toHaveLength(1);
    expect(await visible(outsider, 'reactions')).toEqual([]);
  });

  it('SOC-R4: 다른 그룹 대상에 toggle_reaction은 not_member', async () => {
    const { owner, gid, cid, rid, mid, outsider } = await setup();
    await expectPgError(toggle(outsider, { type: 'record', targetId: rid }, 'heart'), 'not_member');
    await expectPgError(toggle(outsider, { type: 'message', targetId: mid }, 'heart'), 'not_member');
    await expectPgError(
      toggle(outsider, { type: 'day_reel', reelUser: owner, reelChallenge: cid, reelDay: '2026-11-21' }, 'heart'),
      'not_member',
    );
    expect(await adminCount('reactions', 'group_id = $1', [gid])).toBe(0);
  });

  it('SOC-R4: 나간 멤버는 새로 남길 수 없고 남긴 것은 남음', async () => {
    const { owner, gid, m, rid, mid } = await setup();
    await toggle(m, { type: 'record', targetId: rid }, 'heart');
    await db.as(m, (q) => q.query('select public.leave_group($1)', [gid]));
    await expectPgError(toggle(m, { type: 'message', targetId: mid }, 'heart'), 'not_member');
    await expectPgError(toggle(m, { type: 'record', targetId: rid }, 'heart'), 'not_member');
    expect(await visible(owner, 'reactions', 'record_id = $1', [rid])).toHaveLength(1);
  });

  it('SOC-R4: 직접 insert는 RLS로 거부', async () => {
    const { gid, m, rid } = await setup();
    const reactionSql = `insert into public.reactions (target_type, record_id, group_id, user_id, kind)
                         values ('record', '${rid}', '${gid}', '${m}', 'heart')`;
    expect(await pgErrorCode(db.as(m, (q) => q.query(reactionSql)))).toBe('42501');
    expect(await adminCount('reactions', 'group_id = $1', [gid])).toBe(0);
  });

  it('SOC-R4: anon은 toggle_reaction을 부를 수 없음', async () => {
    const { m, rid } = await setup();
    expect(await pgErrorCode(toggle(null, { type: 'record', targetId: rid }, 'heart'))).toBe('42501');
  });

  it('REC-R12 대비: 기록을 지우면(admin delete) 그 기록의 리액션도 지워짐', async () => {
    const { owner, m, rid } = await setup();
    await toggle(m, { type: 'record', targetId: rid }, 'heart');
    await toggle(owner, { type: 'record', targetId: rid }, 'fire');
    await db.admin.query('delete from public.records where id = $1', [rid]);
    expect(await adminCount('reactions', 'record_id = $1', [rid])).toBe(0);
  });
});

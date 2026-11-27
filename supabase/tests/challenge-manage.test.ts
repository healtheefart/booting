import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt, type ChallengeInput } from './helpers/fixtures';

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
const call = (uid: string, sql: string, args: unknown[]) => db.as(uid, (q) => q.query(sql, args));
const update = (uid: string, cid: string, patch: Record<string, unknown>) =>
  call(uid, 'select public.update_challenge($1, $2::jsonb)', [cid, JSON.stringify(patch)]);
const del = (uid: string, cid: string) => call(uid, 'select public.delete_challenge($1)', [cid]);
const count = async (sql: string, params: unknown[]) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]?.n;

/** owner(방장) + creator(만든 사람) + other(일반 멤버). 챌린지는 creator가 만들었고 11/01에 시작했다. */
async function setup(p: Partial<ChallengeInput> = {}) {
  await db.setNow(NOW);
  const owner = await db.createUser({ nickname: '방장', onboarded: true });
  const gid = await makeGroup(db, owner);
  const creator = await addMember(db, gid, owner, '만든이');
  const other = await addMember(db, gid, owner, '다른이');
  const cid = await makeChallenge(db, creator, { group_id: gid, goal_value: 4, ...p });
  return { owner, creator, other, gid, cid };
}

const row = async (cid: string) =>
  (
    await db.admin.query<{
      title: string;
      end_date: string;
      goal_value: string | null;
      budget_amount: string | null;
      ranking_enabled: boolean;
    }>(
      'select title, end_date::text as end_date, goal_value::text as goal_value, budget_amount::text as budget_amount, ranking_enabled from public.challenges where id = $1',
      [cid],
    )
  ).rows[0]!;

describe('update_challenge', () => {
  it('CHL-R11: 만든 사람이 title·end_date·goal_value 수정, challenge_progress rate 다시 계산', async () => {
    const { creator, cid } = await setup();
    await recordAt(db, creator, cid, kst('2026-11-23 09:00'));
    const rate = async () =>
      (
        await db.as(creator, (q) =>
          q.query<{ rate: string }>('select rate::text as rate from public.challenge_progress($1)', [cid]),
        )
      ).rows[0]?.rate;
    expect(Number(await rate())).toBeCloseTo(0.25);

    await update(creator, cid, { title: '  새 제목  ', end_date: '2027-01-31', goal_value: 2 });
    expect(await row(cid)).toMatchObject({ title: '새 제목', end_date: '2027-01-31', goal_value: '2' });
    expect(Number(await rate())).toBeCloseTo(0.5);
  });

  it('CHL-R11: owner(만든 사람 아님)도 수정 가능', async () => {
    const { owner, cid } = await setup();
    await update(owner, cid, { title: '방장이 바꿈' });
    expect((await row(cid)).title).toBe('방장이 바꿈');
  });

  it('CHL-R11: 일반 멤버는 not_allowed', async () => {
    const { other, cid } = await setup();
    await expectPgError(update(other, cid, { title: 'x' }), 'not_allowed');
    await expectPgError(del(other, cid), 'not_allowed');
    expect((await row(cid)).title).toBe('헬스 30일');
  });

  it('CHL-R11: 그룹 멤버가 아닌 사람과 없는 챌린지는 not_allowed', async () => {
    const { cid } = await setup();
    const outsider = await db.createUser({ onboarded: true });
    await expectPgError(update(outsider, cid, { title: 'x' }), 'not_allowed');
    await expectPgError(update(outsider, '00000000-0000-0000-0000-000000000000', { title: 'x' }), 'not_allowed');
  });

  it('CHL-R11: 그룹을 나간 만든 사람은 not_allowed', async () => {
    const { creator, gid, cid } = await setup();
    await call(creator, 'select public.leave_group($1)', [gid]);
    await expectPgError(update(creator, cid, { title: 'x' }), 'not_allowed');
    await expectPgError(del(creator, cid), 'not_allowed');
  });

  it('CHL-R11: 로그인하지 않으면 거부', async () => {
    const { cid } = await setup();
    expect(
      await pgErrorCode(db.as(null, (q) => q.query('select public.update_challenge($1, $2::jsonb)', [cid, '{}']))),
    ).toBe('42501');
  });

  it('CHL-R11: can_manage_challenge는 만든 사람·owner만 true', async () => {
    const { owner, creator, other, cid } = await setup();
    const can = async (uid: string) =>
      (await call(uid, 'select public.can_manage_challenge($1) as ok', [cid])).rows[0] as { ok: boolean };
    expect(await can(creator)).toEqual({ ok: true });
    expect(await can(owner)).toEqual({ ok: true });
    expect(await can(other)).toEqual({ ok: false });
  });

  it('CHL-R11: patch에 record_limit·type·fields 키가 있으면 invalid_patch', async () => {
    const { creator, cid } = await setup();
    for (const patch of [
      { record_limit: { mode: 'none' } },
      { type: 'budget' },
      { fields: [] },
      { metric_field_id: null },
      { icon: 'x' },
      { title: '괜찮음', type: 'proof' },
    ]) {
      await expectPgError(update(creator, cid, patch), 'invalid_patch');
    }
    await expectPgError(call(creator, 'select public.update_challenge($1, $2::jsonb)', [cid, '[]']), 'invalid_patch');
    expect((await row(cid)).title).toBe('헬스 30일');
  });

  it('CHL-R11: 시작 후 challenge_fields update·delete 0행', async () => {
    const { creator, cid } = await setup({
      fields: [{ key: 'memo', label: '메모', kind: 'text', required: false }],
    });
    const upd = await db.as(creator, (q) =>
      q.query(`update public.challenge_fields set label = '바꿈' where challenge_id = $1`, [cid]),
    );
    expect(upd.affectedRows).toBe(0);
    const rm = await db.as(creator, (q) =>
      q.query('delete from public.challenge_fields where challenge_id = $1', [cid]),
    );
    expect(rm.affectedRows).toBe(0);
    expect(await count('public.challenge_fields where challenge_id = $1', [cid])).toBe(1);
  });

  it('CHL-R11: end_date < start_date는 invalid_challenge', async () => {
    const { creator, cid } = await setup();
    await expectPgError(update(creator, cid, { end_date: '2026-10-31' }), 'invalid_challenge');
    await update(creator, cid, { end_date: '2026-11-01' });
  });

  it('CHL-R11: 제목 공백 포함 1~20자 위반·잘못된 값 타입은 invalid_challenge', async () => {
    const { creator, cid } = await setup();
    await expectPgError(update(creator, cid, { title: '   ' }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { title: '가'.repeat(21) }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { title: 5 }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { end_date: 'abc' }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { goal_value: 'a' }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { ranking_enabled: 'yes' }), 'invalid_challenge');
    await update(creator, cid, { title: '가'.repeat(20) });
  });

  it('CHL-R11: 타입에 없는 목표·예산은 invalid_challenge', async () => {
    const { creator, cid } = await setup();
    await expectPgError(update(creator, cid, { goal_value: 0 }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { goal_value: 1.5 }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { goal_value: null }), 'invalid_challenge');
    await expectPgError(update(creator, cid, { budget_amount: 1000 }), 'invalid_challenge');

    const b = await setup({
      type: 'budget',
      goal_value: null,
      budget_amount: 50000,
      fields: [{ key: 'amount', label: '금액', kind: 'number', required: true }],
      metric_field_key: 'amount',
    });
    await expectPgError(update(b.creator, b.cid, { goal_value: 3 }), 'invalid_challenge');
    await expectPgError(update(b.creator, b.cid, { budget_amount: 0 }), 'invalid_challenge');
    await update(b.creator, b.cid, { budget_amount: 70000 });
    expect((await row(b.cid)).budget_amount).toBe('70000');
  });

  it('CHL-R15: update_challenge로 ranking_enabled true 저장', async () => {
    const { owner, cid } = await setup();
    expect((await row(cid)).ranking_enabled).toBe(false);
    await update(owner, cid, { ranking_enabled: true });
    expect((await row(cid)).ranking_enabled).toBe(true);
    await update(owner, cid, { ranking_enabled: false });
    expect((await row(cid)).ranking_enabled).toBe(false);
  });
});

describe('delete_challenge', () => {
  it("CHL-R12: delete_challenge 후 fields·participants·records 0행, '{gid}/{cid}/' 접두사 등록", async () => {
    const { creator, gid, cid } = await setup({
      fields: [{ key: 'memo', label: '메모', kind: 'text', required: false }],
    });
    await recordAt(db, creator, cid, kst('2026-11-23 09:00'));
    await del(creator, cid);

    expect(await count('public.challenges where id = $1', [cid])).toBe(0);
    expect(await count('public.challenge_fields where challenge_id = $1', [cid])).toBe(0);
    expect(await count('public.challenge_participants where challenge_id = $1', [cid])).toBe(0);
    expect(await count('public.records where challenge_id = $1', [cid])).toBe(0);
    const d = await db.admin.query<{ bucket: string; path: string; is_prefix: boolean }>(
      'select bucket, path, is_prefix from public.storage_deletions where path = $1',
      [`${gid}/${cid}/`],
    );
    expect(d.rows).toEqual([{ bucket: 'records', path: `${gid}/${cid}/`, is_prefix: true }]);
  });

  it('CHL-R12: owner도 삭제하고, 활동 소식 메시지는 남는다', async () => {
    const { owner, creator, gid, cid } = await setup();
    await recordAt(db, creator, cid, kst('2026-11-23 09:00'));
    const before = await count('public.messages where group_id = $1', [gid]);
    await del(owner, cid);
    expect(await count('public.challenges where id = $1', [cid])).toBe(0);
    expect(await count('public.messages where group_id = $1', [gid])).toBe(before);
  });

  it('CHL-R12: 일반 멤버는 not_allowed', async () => {
    const { other, cid } = await setup();
    await expectPgError(del(other, cid), 'not_allowed');
    expect(await count('public.challenges where id = $1', [cid])).toBe(1);
  });

  it('CHL-R12: 로그인하지 않으면 거부', async () => {
    const { cid } = await setup();
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.delete_challenge($1)', [cid])))).toBe('42501');
  });
});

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
const deleteRecord = (uid: string, id: string) => db.as(uid, (q) => q.query('select public.delete_record($1)', [id]));
const count = async (sql: string, params: unknown[]) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]?.n;

async function setup(p: Partial<ChallengeInput> = {}) {
  await db.setNow(NOW);
  const owner = await db.createUser({ nickname: '방장', onboarded: true });
  const gid = await makeGroup(db, owner);
  const member = await addMember(db, gid, owner, '멤버');
  const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4, ...p });
  return { owner, member, gid, cid };
}

describe('delete_record', () => {
  it('REC-R12: delete_record 후 기록·활동 소식 메시지 0행, 영상·썸네일 경로 2건 등록, progress 다시 계산', async () => {
    const { owner, cid } = await setup();
    const keep = await recordAt(db, owner, cid, kst('2026-11-22 09:00'));
    const rid = await recordAt(db, owner, cid, kst('2026-11-23 09:00'));
    const paths = (
      await db.admin.query<{ video_path: string; thumb_path: string }>(
        'select video_path, thumb_path from public.records where id = $1',
        [rid],
      )
    ).rows[0]!;
    expect(await count(`public.messages where ref_type = 'record' and ref_id = $1`, [rid])).toBe(1);
    const days = async () =>
      (await db.as(owner, (q) => q.query<{ days: number }>('select days from public.challenge_progress($1)', [cid])))
        .rows[0]?.days;
    expect(await days()).toBe(2);

    await deleteRecord(owner, rid);

    expect(await count('public.records where id = $1', [rid])).toBe(0);
    expect(await count('public.records where id = $1', [keep])).toBe(1);
    expect(await count(`public.messages where ref_type = 'record' and ref_id = $1`, [rid])).toBe(0);
    expect(await count(`public.messages where ref_type = 'record' and ref_id = $1`, [keep])).toBe(1);
    const d = await db.admin.query<{ bucket: string; path: string; is_prefix: boolean }>(
      'select bucket, path, is_prefix from public.storage_deletions where path like $1 order by path',
      [`%${rid}%`],
    );
    expect(d.rows).toEqual(
      [paths.video_path, paths.thumb_path].sort().map((path) => ({ bucket: 'records', path, is_prefix: false })),
    );
    expect(await days()).toBe(1);
  });

  it('REC-R12: 남의 기록은 not_allowed', async () => {
    const { owner, member, cid } = await setup();
    await db.as(member, (q) => q.query('select public.join_challenge($1)', [cid]));
    const rid = await recordAt(db, member, cid, kst('2026-11-23 09:00'));
    await expectPgError(deleteRecord(owner, rid), 'not_allowed');
    await expectPgError(deleteRecord(owner, '00000000-0000-0000-0000-000000000000'), 'not_allowed');
    expect(await count('public.records where id = $1', [rid])).toBe(1);
    expect(await count('public.storage_deletions where path like $1', [`%${rid}%`])).toBe(0);
  });

  it('REC-R12: 만료된 기록(video_path null)은 경로를 넣지 않음', async () => {
    const { owner, cid } = await setup();
    const rid = await recordAt(db, owner, cid, kst('2026-11-23 09:00'));
    // 보관 기간이 지나 파일이 정리된 기록(expire_record_media가 하는 일)
    await db.admin.query(
      'update public.records set video_path = null, thumb_path = null, media_expired_at = now() where id = $1',
      [rid],
    );
    await deleteRecord(owner, rid);
    expect(await count('public.records where id = $1', [rid])).toBe(0);
    expect(await count('public.storage_deletions where path like $1', [`%${rid}%`])).toBe(0);
  });

  it('REC-R12: 로그인하지 않으면 거부', async () => {
    const { owner, cid } = await setup();
    const rid = await recordAt(db, owner, cid, kst('2026-11-23 09:00'));
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.delete_record($1)', [rid])))).toBe('42501');
  });
});

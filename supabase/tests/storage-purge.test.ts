import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { makeGroup } from './helpers/fixtures';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe('storage_deletions', () => {
  it('GRP-R14: authenticated는 storage_deletions select·insert 0행/거부', async () => {
    const uid = await db.createUser({ onboarded: true });
    await db.admin.query(`insert into public.storage_deletions (bucket, path) values ('records', 'x/y.mp4')`);
    // 권한 자체가 없어 거부된다(42501)
    expect(await pgErrorCode(db.as(uid, (q) => q.query('select * from public.storage_deletions')))).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(uid, (q) => q.query(`insert into public.storage_deletions (bucket, path) values ('records', 'z')`)),
      ),
    ).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.storage_deletions')))).toBe('42501');
  });

  it('GRP-R14: 처리 상태 열은 기본값(attempts 0, last_error·done_at null)', async () => {
    const r = await db.admin.query<{ attempts: number; last_error: string | null; done_at: string | null }>(
      `insert into public.storage_deletions (bucket, path) values ('avatars', 'u/a.jpg')
       returning attempts, last_error, done_at`,
    );
    expect(r.rows[0]).toEqual({ attempts: 0, last_error: null, done_at: null });
  });

  it('GRP-R14: delete_group_rows는 버킷마다 접두사 행을 넣음', async () => {
    const owner = await db.createUser({ onboarded: true });
    const gid = await makeGroup(db, owner);
    await db.admin.query('select public.delete_group_rows($1)', [gid]);
    const r = await db.admin.query<{ bucket: string; path: string; is_prefix: boolean }>(
      'select bucket, path, is_prefix from public.storage_deletions where path like $1 order by bucket',
      [`${gid}/%`],
    );
    expect(r.rows.length).toBeGreaterThanOrEqual(1);
    expect(r.rows.every((x) => x.path === `${gid}/` && x.is_prefix)).toBe(true);
    expect(r.rows.map((x) => x.bucket)).toContain('records');
  });
});

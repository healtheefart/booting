import { createTestDb, expectPgError, type TestDb } from './helpers/db';
import { makeChallenge, makeGroup } from './helpers/fixtures';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe('test:db 하네스', () => {
  it('createUser 후 as(uid)에서 auth.uid()가 그 uid', async () => {
    const uid = await db.createUser();
    const r = await db.as(uid, (q) => q.query<{ uid: string }>('select auth.uid()::text as uid'));
    expect(r.rows[0]?.uid).toBe(uid);
  });

  it('as(uid)는 authenticated 역할, as(null)은 anon 역할이고 uid는 null', async () => {
    const a = await db.as(await db.createUser(), (q) => q.query<{ r: string }>('select current_user as r'));
    expect(a.rows[0]?.r).toBe('authenticated');
    const n = await db.as(null, (q) =>
      q.query<{ r: string; uid: string | null }>('select current_user as r, auth.uid() as uid'),
    );
    expect(n.rows[0]).toEqual({ r: 'anon', uid: null });
  });

  it('as()가 끝나면 역할이 슈퍼유저로 돌아온다', async () => {
    await db.as(await db.createUser(), (q) => q.query('select 1'));
    const r = await db.admin.query<{ r: string }>('select current_user as r');
    expect(r.rows[0]?.r).toBe('postgres');
  });

  it('setNow 후 app_now()가 그 값이고 null이면 실제 now()', async () => {
    await db.setNow('2026-11-23T03:00:00Z');
    const r = await db.admin.query<{ t: string }>(
      `select to_char(public.app_now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as t`,
    );
    expect(r.rows[0]?.t).toBe('2026-11-23T03:00:00');
    await db.setNow(null);
    const n = await db.admin.query<{ same: boolean }>(
      'select abs(extract(epoch from public.app_now() - now())) < 1 as same',
    );
    expect(n.rows[0]?.same).toBe(true);
  });

  it('PGlite에서 Asia/Seoul 시간대 변환이 된다', async () => {
    const r = await db.admin.query<{ t: string }>(
      `select ('2026-11-22T18:59:00Z'::timestamptz at time zone 'Asia/Seoul')::text as t`,
    );
    expect(r.rows[0]?.t).toBe('2026-11-23 03:59:00');
  });

  it('onboarded 사용자는 닉네임과 age_confirmed_at이 채워진다', async () => {
    const uid = await db.createUser({ nickname: '하네스', onboarded: true });
    const r = await db.admin.query<{ nickname: string; ok: boolean }>(
      'select nickname, age_confirmed_at is not null as ok from public.profiles where id = $1',
      [uid],
    );
    expect(r.rows[0]).toEqual({ nickname: '하네스', ok: true });
  });

  it('expectPgError는 메시지 코드가 맞으면 통과하고 다르면 실패한다', async () => {
    const boom = db.admin.query(`do $$ begin raise exception using errcode = 'P0001', message = 'x_code'; end $$`);
    await expectPgError(boom, 'x_code');
    const boom2 = db.admin.query(`do $$ begin raise exception using errcode = 'P0001', message = 'other'; end $$`);
    await expect(expectPgError(boom2, 'x_code')).rejects.toThrow();
    await expect(expectPgError(Promise.resolve(1), 'x_code')).rejects.toThrow();
  });

  it('storage.foldername은 마지막 파일 이름을 뺀 폴더 배열', async () => {
    const r = await db.admin.query<{ f: string[] }>(`select storage.foldername('g/c/r.mp4') as f`);
    expect(r.rows[0]?.f).toEqual(['g', 'c']);
  });
  it('makeChallenge 기본 종료일은 오늘(day_key)이 2028년 이후여도 지나지 않는다(#315)', async () => {
    const uid = await db.createUser({ onboarded: true });
    const gid = await makeGroup(db, uid);
    await db.setNow('2028-01-05T03:00:00Z');
    try {
      const cid = await makeChallenge(db, uid, { group_id: gid });
      const r = await db.admin.query<{ ok: boolean }>(
        'select end_date >= public.current_day_key() as ok from public.challenges where id = $1',
        [cid],
      );
      expect(r.rows[0]?.ok).toBe(true);
    } finally {
      await db.setNow(null);
    }
  });
});

/**
 * 영상 1년 보관 정리(05-records REC-R16, ADR-0007)와 예약 작업(000408).
 * pg_cron·pg_net·Vault는 PGlite에 없으니 호스팅 등록은 Task 4 Step 3(HUMAN-GATE)에서 확인한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge, makeGroup, recordAt } from './helpers/fixtures';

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
const expire = () => db.asService((q) => q.query<{ n: number }>('select public.expire_record_media() as n'));
const count = async (sql: string, params: unknown[]) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]?.n;

/** 기록을 만든 뒤 촬영 시각을 NOW 기준으로 옮긴다(삽입은 24시간 안만 허용되므로) */
async function oldRecord(offsetSql: string, values: Record<string, unknown> = {}) {
  await db.setNow(NOW);
  const owner = await db.createUser({ nickname: '방장', onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid, goal_value: 4 });
  const rid = await recordAt(db, owner, cid, kst('2026-11-23 09:00'), values);
  await db.setNow(NOW);
  await db.admin.query(`update public.records set captured_at = public.app_now() - (${offsetSql}) where id = $1`, [
    rid,
  ]);
  return { owner, cid, rid };
}

describe('expire_record_media', () => {
  it('REC-R16: 1년+1분 지난 기록만 경로 2건 등록·path null·media_expired_at 설정', async () => {
    const old = await oldRecord(`interval '1 year 1 minute'`);
    const before = (
      await db.admin.query<{ video_path: string; thumb_path: string }>(
        'select video_path, thumb_path from public.records where id = $1',
        [old.rid],
      )
    ).rows[0]!;
    await db.setNow(NOW);
    const res = await expire();
    expect(res.rows[0]?.n).toBe(1);
    const r = (
      await db.admin.query<{ video_path: string | null; thumb_path: string | null; expired: string | null }>(
        'select video_path, thumb_path, media_expired_at::text as expired from public.records where id = $1',
        [old.rid],
      )
    ).rows[0]!;
    expect(r.video_path).toBeNull();
    expect(r.thumb_path).toBeNull();
    expect(r.expired).not.toBeNull();
    expect(new Date(r.expired!).toISOString()).toBe(NOW);
    const d = await db.admin.query<{ bucket: string; path: string; is_prefix: boolean }>(
      'select bucket, path, is_prefix from public.storage_deletions where path like $1 order by path',
      [`%${old.rid}%`],
    );
    expect(d.rows).toEqual(
      [before.video_path, before.thumb_path].sort().map((p) => ({ bucket: 'records', path: p, is_prefix: false })),
    );
  });

  it('REC-R16: 1년-1분 기록은 그대로', async () => {
    await db.setNow(NOW);
    await expire(); // 앞선 테스트가 남긴 만료 대상을 먼저 비운다
    const fresh = await oldRecord(`interval '1 year' - interval '1 minute'`);
    await db.setNow(NOW);
    expect((await expire()).rows[0]?.n).toBe(0);
    const r = (
      await db.admin.query<{ video_path: string | null; expired: string | null }>(
        'select video_path, media_expired_at::text as expired from public.records where id = $1',
        [fresh.rid],
      )
    ).rows[0]!;
    expect(r.video_path).not.toBeNull();
    expect(r.expired).toBeNull();
    expect(await count('public.storage_deletions where path like $1', [`%${fresh.rid}%`])).toBe(0);
  });

  it('REC-R16: values와 challenge_progress 값 유지', async () => {
    const old = await oldRecord(`interval '1 year 1 minute'`);
    const values = async () =>
      (await db.admin.query<{ values: unknown }>('select "values" from public.records where id = $1', [old.rid]))
        .rows[0]?.values;
    const progress = async () =>
      (await db.as(old.owner, (q) => q.query('select * from public.challenge_progress($1)', [old.cid]))).rows;
    const vBefore = await values();
    const pBefore = await progress();
    await db.setNow(NOW);
    await expire();
    expect(await values()).toEqual(vBefore);
    expect(await progress()).toEqual(pBefore);
  });

  it('REC-R16: 두 번 실행하면 두 번째는 0 반환, 경로 중복 없음', async () => {
    const old = await oldRecord(`interval '1 year 1 minute'`);
    await db.setNow(NOW);
    expect((await expire()).rows[0]?.n).toBe(1);
    expect((await expire()).rows[0]?.n).toBe(0);
    expect(await count('public.storage_deletions where path like $1', [`%${old.rid}%`])).toBe(2);
  });

  it('REC-R16: authenticated의 expire_record_media 호출 거부', async () => {
    const old = await oldRecord(`interval '1 year 1 minute'`);
    expect(await pgErrorCode(db.as(old.owner, (q) => q.query('select public.expire_record_media()')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.expire_record_media()')))).toBe('42501');
  });

  it('REEL-R11: 정리 후 day_reel video_expired true', async () => {
    const old = await oldRecord(`interval '1 year 1 minute'`);
    const dk = (
      await db.admin.query<{ d: string }>('select day_key::text as d from public.records where id = $1', [old.rid])
    ).rows[0]!.d;
    const reel = () =>
      db.as(old.owner, (q) =>
        q.query<{ video_expired: boolean; video_path: string | null }>(
          'select video_expired, video_path from public.day_reel($1, $2, $3)',
          [old.cid, old.owner, dk],
        ),
      );
    expect((await reel()).rows[0]?.video_expired).toBe(false);
    await db.setNow(NOW);
    await expire();
    const after = (await reel()).rows[0]!;
    expect(after.video_expired).toBe(true);
    expect(after.video_path).toBeNull();
  });
});

describe('cron_jobs(000408, 000801)', () => {
  it('REC-R16: authenticated는 kick_purge_storage를 실행할 수 없음', async () => {
    const uid = await db.createUser({ nickname: '일반', onboarded: true });
    expect(await pgErrorCode(db.as(uid, (q) => q.query('select public.kick_purge_storage()')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.kick_purge_storage()')))).toBe('42501');
    // service_role은 실행할 수 있고 pg_net·Vault가 없으면 아무 일도 하지 않는다
    await db.asService((q) => q.query('select public.kick_purge_storage()'));
  });

  it('000801: register_cron_jobs가 M5 작업 2개를 포함하고 care-tick 없이 등록하며 비밀 값이 없음', () => {
    const src = fs
      .readFileSync(path.resolve(__dirname, '..', 'migrations', '20261123000801_remove_care_nudge.sql'), 'utf8')
      .replace(/--[^\n]*/g, '');
    expect(src).toContain('create or replace function public.register_cron_jobs()');
    for (const name of ['send-push-every-minute', 'notify-media-expiring', 'purge-storage', 'expire-record-media']) {
      expect(src).toContain(`cron.schedule('${name}'`);
    }
    expect(src).toContain('30 19 * * *');
    expect(src).not.toContain("cron.schedule('care-tick'");
    expect(src).toContain('return 6;');
    expect(src).not.toMatch(/https?:\/\//);
    expect(src).not.toMatch(/Bearer [A-Za-z0-9]/);
  });
});

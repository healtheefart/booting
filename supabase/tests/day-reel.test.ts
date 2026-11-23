import { createTestDb, type TestDb } from './helpers/db';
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

type Clip = {
  record_id: string;
  video_path: string | null;
  duration_ms: number;
  video_expired: boolean;
  values: unknown;
};

const reel = async (viewer: string, cid: string, uid: string, day: string) =>
  (
    await db.as(viewer, (q) =>
      q.query<Clip>(
        `select record_id::text as record_id, video_path, duration_ms, video_expired, "values"
           from public.day_reel($1, $2, $3::date)`,
        [cid, uid, day],
      ),
    )
  ).rows;

async function setup() {
  await db.setNow(kst('2026-11-20 12:00'));
  const owner = await db.createUser({ onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid });
  const other = await makeChallenge(db, owner, { group_id: gid, title: '다른 챌린지' });
  const m = await addMember(db, gid, owner);
  for (const c of [cid, other]) await db.as(m, (q) => q.query('select public.join_challenge($1)', [c]));
  return { owner, gid, cid, other, m };
}

describe('day_reel', () => {
  it('REEL-R1: 다른 사용자·챌린지·day_key가 섞이지 않고 captured_at 오름차순', async () => {
    const { owner, cid, other, m } = await setup();
    const late = await recordAt(db, owner, cid, kst('2026-11-21 20:00'));
    const early = await recordAt(db, owner, cid, kst('2026-11-21 08:00'));
    const night = await recordAt(db, owner, cid, kst('2026-11-22 03:30')); // 11/21에 속함
    await recordAt(db, owner, cid, kst('2026-11-22 04:00')); // 11/22
    await recordAt(db, owner, other, kst('2026-11-21 09:00'));
    await recordAt(db, m, cid, kst('2026-11-21 09:00'));
    const clips = await reel(m, cid, owner, '2026-11-21');
    expect(clips.map((c) => c.record_id)).toEqual([early, late, night]);
    expect(clips[0]).toMatchObject({ duration_ms: 3000, video_expired: false, values: {} });
  });

  it('REEL-R1: 나간 멤버의 기록도 나옴', async () => {
    const { owner, gid, cid, m } = await setup();
    const id = await recordAt(db, m, cid, kst('2026-11-21 09:00'));
    await db.as(m, (q) => q.query('select public.leave_group($1)', [gid]));
    const clips = await reel(owner, cid, m, '2026-11-21');
    expect(clips.map((c) => c.record_id)).toEqual([id]);
  });

  it('REEL-R2: 비멤버 0행', async () => {
    const { owner, cid } = await setup();
    await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
    const outsider = await db.createUser({ onboarded: true });
    await makeGroup(db, outsider, '남의 집');
    expect(await reel(outsider, cid, owner, '2026-11-21')).toEqual([]);
  });

  it('REEL-R11: video_path null이면 video_expired true', async () => {
    const { owner, cid } = await setup();
    const id = await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
    await db.admin.query('update public.records set video_path = null, media_expired_at = now() where id = $1', [id]);
    const clips = await reel(owner, cid, owner, '2026-11-21');
    expect(clips).toEqual([expect.objectContaining({ record_id: id, video_path: null, video_expired: true })]);
  });
});

import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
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

type Row = {
  user_id: string;
  display_name: string | null;
  left: boolean;
  record_id: string | null;
  challenge_id: string | null;
  challenge_title: string | null;
  challenge_icon: string | null;
  captured_at: string | null;
  video_path: string | null;
  thumb_path: string | null;
  memo: string | null;
  values: unknown;
  fields: unknown;
};

const DAY = '2026-11-21';

const clips = async (viewer: string, gid: string, cid: string | null, day = DAY) =>
  (
    await db.as(viewer, (q) =>
      q.query<Row>(
        `select user_id::text as user_id, display_name, "left", record_id::text as record_id,
                challenge_id::text as challenge_id, challenge_title, challenge_icon, captured_at,
                video_path, thumb_path, memo, "values", fields
           from public.member_day_clips($1, $2, $3::date)`,
        [gid, cid, day],
      ),
    )
  ).rows;

const join = (uid: string, cid: string) => db.as(uid, (q) => q.query('select public.join_challenge($1)', [cid]));

/** owner(방장)·m·n이 한 그룹. cid, other 두 챌린지에 owner·m이 참여(n은 그룹 멤버지만 참여 안 함) */
async function setup() {
  await db.setNow(kst('2026-11-20 12:00'));
  const owner = await db.createUser({ nickname: '방장', onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid, title: '물 마시기' });
  const other = await makeChallenge(db, owner, { group_id: gid, title: '걷기' });
  const m = await addMember(db, gid, owner, '멤버');
  const n = await addMember(db, gid, owner, '구경꾼');
  for (const c of [cid, other]) await join(m, c);
  return { owner, gid, cid, other, m, n };
}

const recordIds = (rows: Row[]) => rows.filter((r) => r.record_id).map((r) => r.record_id);

describe('member_day_clips', () => {
  it('REEL-R14: 챌린지 범위는 그 챌린지 그날 기록만, captured_at 오름차순', async () => {
    const { owner, gid, cid, other, m } = await setup();
    const late = await recordAt(db, owner, cid, kst('2026-11-21 20:00'));
    const early = await recordAt(db, owner, cid, kst('2026-11-21 08:00'));
    const night = await recordAt(db, owner, cid, kst('2026-11-22 03:30')); // 11/21에 속함
    await recordAt(db, owner, cid, kst('2026-11-22 04:00')); // 11/22
    await recordAt(db, owner, other, kst('2026-11-21 09:00'));
    const mine = await recordAt(db, m, cid, kst('2026-11-21 09:00'));
    const rows = await clips(m, gid, cid);
    expect(rows.filter((r) => r.user_id === owner).map((r) => r.record_id)).toEqual([early, late, night]);
    expect(rows.filter((r) => r.user_id === m).map((r) => r.record_id)).toEqual([mine]);
    expect(rows.every((r) => r.challenge_id === cid)).toBe(true);
    // 가장 최근 기록이 있는 사람이 위(REEL-R16)
    expect(rows[0]?.user_id).toBe(owner);
    expect(rows.find((r) => r.record_id === early)).toMatchObject({
      display_name: '방장',
      left: false,
      challenge_title: '물 마시기',
      values: {},
    });
  });

  it('REEL-R15: 그룹 범위는 그 그룹 모든 챌린지 그날 기록, 다른 그룹 기록 없음', async () => {
    const { owner, gid, cid, other, m } = await setup();
    const a = await recordAt(db, m, cid, kst('2026-11-21 08:00'));
    const b = await recordAt(db, m, other, kst('2026-11-21 09:00'));
    const gid2 = await makeGroup(db, m, '다른 집');
    const cid2 = await makeChallenge(db, m, { group_id: gid2 });
    await recordAt(db, m, cid2, kst('2026-11-21 10:00'));
    const rows = await clips(owner, gid, null);
    expect(rows.filter((r) => r.user_id === m).map((r) => r.record_id)).toEqual([a, b]);
    expect(rows.find((r) => r.record_id === b)).toMatchObject({ challenge_id: other, challenge_title: '걷기' });
  });

  it('REEL-R14·R15: 기록 없는 참여자·멤버는 record_id null 행', async () => {
    const { owner, gid, cid, m, n } = await setup();
    await recordAt(db, m, cid, kst('2026-11-21 08:00'));
    const byChallenge = await clips(owner, gid, cid);
    // 참여자 owner는 기록 없음 행, 참여하지 않은 n은 없음
    expect(byChallenge.filter((r) => r.user_id === owner)).toEqual([
      expect.objectContaining({ record_id: null, left: false, display_name: '방장' }),
    ]);
    expect(byChallenge.some((r) => r.user_id === n)).toBe(false);
    expect(byChallenge[0]?.user_id).toBe(m); // 기록 있는 사람이 위
    const byGroup = await clips(owner, gid, null);
    expect(byGroup.map((r) => [r.user_id, r.record_id === null])).toEqual(
      expect.arrayContaining([
        [owner, true],
        [n, true],
        [m, false],
      ]),
    );
    expect(byGroup).toHaveLength(3);
    expect(byGroup[0]?.user_id).toBe(m);
  });

  it('REEL-R14·R15: 나간 멤버·참여 취소한 사람도 그날 기록이 있으면 나옴(left=true)', async () => {
    const { owner, gid, cid, other, m, n } = await setup();
    await join(n, cid);
    const byN = await recordAt(db, n, cid, kst('2026-11-21 08:00'));
    const byM = await recordAt(db, m, other, kst('2026-11-21 09:00'));
    await db.as(n, (q) => q.query('select public.leave_challenge($1)', [cid]));
    await db.as(m, (q) => q.query('select public.leave_group($1)', [gid]));
    const byChallenge = await clips(owner, gid, cid);
    expect(byChallenge.find((r) => r.user_id === n)).toMatchObject({
      record_id: byN,
      left: true,
      display_name: '구경꾼',
    });
    // 기록 없이 나간 m은 챌린지 목록에 없음
    expect(byChallenge.some((r) => r.user_id === m)).toBe(false);
    const byGroup = await clips(owner, gid, null);
    expect(byGroup.find((r) => r.user_id === m)).toMatchObject({ record_id: byM, left: true, display_name: '멤버' });
    expect(byGroup.find((r) => r.user_id === n)).toMatchObject({ record_id: byN, left: false });
  });

  it('REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐', async () => {
    const { owner, gid, cid, m, n } = await setup();
    await join(n, cid);
    await recordAt(db, m, cid, kst('2026-11-21 08:00'));
    const hidden = await recordAt(db, n, cid, kst('2026-11-21 09:00'));
    const kept = await recordAt(db, n, cid, kst('2026-11-21 10:00'));
    await db.as(owner, (q) => q.query('select public.block_user($1)', [m]));
    await db.as(owner, (q) =>
      q.query('select public.report_content($1, $2, $3, $4)', ['record', hidden, 'spam', null]),
    );
    for (const rows of [await clips(owner, gid, cid), await clips(owner, gid, null)]) {
      expect(rows.some((r) => r.user_id === m)).toBe(false);
      expect(recordIds(rows)).toEqual([kept]);
    }
  });

  it('REEL-R16: 다른 그룹 사용자가 부르면 0행', async () => {
    const { owner, gid, cid } = await setup();
    await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
    const outsider = await db.createUser({ onboarded: true });
    const gid2 = await makeGroup(db, outsider, '남의 집');
    expect(await clips(outsider, gid, cid)).toEqual([]);
    expect(await clips(outsider, gid, null)).toEqual([]);
    // 자기 그룹 id에 남의 챌린지를 섞어도 0행
    expect(await clips(outsider, gid2, cid)).toEqual([]);
  });

  it('REEL-R16: 두 그룹 멤버가 그룹 id와 다른 그룹 챌린지 id를 섞으면 0행', async () => {
    const { gid, m } = await setup();
    const gid2 = await makeGroup(db, m, '다른 집');
    const cid2 = await makeChallenge(db, m, { group_id: gid2 });
    await recordAt(db, m, cid2, kst('2026-11-21 09:00'));
    // m은 두 그룹 모두 볼 수 있지만, 그룹 A id + 그룹 B 챌린지 id는 어느 범위에도 맞지 않는다
    expect(await clips(m, gid, cid2)).toEqual([]);
  });

  it('REEL-R16: 그룹을 나간 사람이 부르면 0행', async () => {
    const { gid, cid, m } = await setup();
    await recordAt(db, m, cid, kst('2026-11-21 09:00'));
    await db.as(m, (q) => q.query('select public.leave_group($1)', [gid]));
    expect(await clips(m, gid, cid)).toEqual([]);
    expect(await clips(m, gid, null)).toEqual([]);
  });

  it('REEL-R16: custom_title을 돌려주지 않음', async () => {
    const { owner, gid, cid } = await setup();
    await db.admin.query(
      `update public.challenge_participants set custom_title = '나만의 제목' where challenge_id = $1`,
      [cid],
    );
    await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
    const cols = (
      await db.admin.query<{ name: string }>(
        `select unnest(p.proargnames) as name from pg_proc p where p.proname = 'member_day_clips'`,
      )
    ).rows.map((r) => r.name);
    expect(cols).not.toContain('custom_title');
    const rows = await clips(owner, gid, cid);
    expect(JSON.stringify(rows)).not.toContain('나만의 제목');
    expect(rows.find((r) => r.record_id)?.challenge_title).toBe('물 마시기');
  });

  it('REEL-R16: anon 실행 거부', async () => {
    const { gid, cid } = await setup();
    expect(
      await pgErrorCode(
        db.as(null, (q) => q.query('select * from public.member_day_clips($1, $2, $3::date)', [gid, cid, DAY])),
      ),
    ).toBe('42501');
  });
});

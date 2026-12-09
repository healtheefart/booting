import { createTestDb, expectPgError, type TestDb } from './helpers/db';
import {
  addMember,
  kst,
  makeChallenge,
  makeGroup,
  makeInvite,
  acceptInvite,
  type ChallengeInput,
} from './helpers/fixtures';

// 끝나지 않은 챌린지 참여 5개 상한(CHL-R24), 끝난 챌린지 되살리기 막기(CHL-R25),
// 나가기·내보내기 때 끝나지 않은 참여 정리(GRP-R10, R13, R23). M8 Task 11, ADR-0040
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

const NOW = kst('2026-11-23 12:00'); // day_key 2026-11-23
const EARLY = kst('2026-11-10 12:00'); // 끝난 챌린지를 만들 때 쓰는 과거 시각

const call = (uid: string, sql: string, args: unknown[]) => db.as(uid, (q) => q.query(sql, args));
const join = (uid: string, cid: string) => call(uid, 'select public.join_challenge($1)', [cid]);
const leaveGroup = (uid: string, gid: string) => call(uid, 'select public.leave_group($1)', [gid]);
const kick = (owner: string, gid: string, uid: string) => call(owner, 'select public.kick_member($1, $2)', [gid, uid]);
const update = (uid: string, cid: string, patch: Record<string, unknown>) =>
  call(uid, 'select public.update_challenge($1, $2::jsonb)', [cid, JSON.stringify(patch)]);
const count = async (sql: string, params: unknown[]) =>
  (await db.admin.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0]!.n;
const isIn = async (uid: string, cid: string) =>
  (await count('public.challenge_participants where user_id = $1 and challenge_id = $2', [uid, cid])) === 1;

/** 그룹에 새 멤버를 하나 들이고 그 사람이 챌린지를 만든다(만든 사람이 상한에 걸리지 않게 매번 새 사람) */
async function challengeIn(gid: string, owner: string, p: Partial<ChallengeInput> = {}) {
  const creator = await addMember(db, gid, owner);
  return makeChallenge(db, creator, { group_id: gid, ...p });
}

async function challengesIn(gid: string, owner: string, n: number, p: Partial<ChallengeInput> = {}) {
  const ids: string[] = [];
  for (let i = 0; i < n; i += 1) ids.push(await challengeIn(gid, owner, p));
  return ids;
}

/** owner의 그룹 + 일반 멤버 u */
async function setup() {
  await db.setNow(NOW);
  const owner = await db.createUser({ nickname: '방장', onboarded: true });
  const gid = await makeGroup(db, owner);
  const u = await addMember(db, gid, owner, '참여자');
  return { owner, gid, u };
}

/** 지금 시각 기준으로 이미 끝난 챌린지(11/01~11/15)를 과거 시각에 만들어 u를 참여시킨다 */
async function endedChallengeWith(gid: string, owner: string, u: string) {
  await db.setNow(EARLY);
  const cid = await challengeIn(gid, owner, { end_date: '2026-11-15' });
  await join(u, cid);
  await db.setNow(NOW);
  return cid;
}

describe('CHL-R24 참여 상한', () => {
  it('CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 6번째 참여는 거부', async () => {
    const { owner, gid, u } = await setup();
    const ids = await challengesIn(gid, owner, 6);
    for (const cid of ids.slice(0, 5)) await join(u, cid);
    await expectPgError(join(u, ids[5]!), 'challenge_participation_limit');
    expect(await isIn(u, ids[5]!)).toBe(false);
  });

  it('CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 새 챌린지 만들기도 거부', async () => {
    const { owner, gid, u } = await setup();
    for (const cid of await challengesIn(gid, owner, 5)) await join(u, cid);
    const before = await count('public.challenges where group_id = $1', [gid]);
    await expectPgError(makeChallenge(db, u, { group_id: gid, title: '여섯째' }), 'challenge_participation_limit');
    // 만들기를 거부하면 챌린지 행도 남지 않는다(같은 트랜잭션)
    expect(await count('public.challenges where group_id = $1', [gid])).toBe(before);
  });

  it('CHL-R24: 끝난 챌린지는 세지 않는다', async () => {
    const { owner, gid, u } = await setup();
    for (let i = 0; i < 5; i += 1) await endedChallengeWith(gid, owner, u);
    const [a, b, c, d, e, f] = await challengesIn(gid, owner, 6);
    for (const cid of [a, b, c, d, e]) await join(u, cid!);
    // 끝난 5개 + 끝나지 않은 5개. 6번째 끝나지 않은 챌린지는 거부
    await expectPgError(join(u, f!), 'challenge_participation_limit');
    expect(await count('public.challenge_participants where user_id = $1', [u])).toBe(10);
  });

  it('CHL-R24: 여러 방 참여를 합쳐 센다', async () => {
    const { owner, gid, u } = await setup();
    const owner2 = await db.createUser({ nickname: '다른방장', onboarded: true });
    const gid2 = await makeGroup(db, owner2, '친구들');
    await acceptInvite(db, u, await makeInvite(db, owner2, gid2));
    for (const cid of await challengesIn(gid, owner, 3)) await join(u, cid);
    for (const cid of await challengesIn(gid2, owner2, 2)) await join(u, cid);
    const sixth = await challengeIn(gid, owner);
    await expectPgError(join(u, sixth), 'challenge_participation_limit');
    await expectPgError(makeChallenge(db, u, { group_id: gid2 }), 'challenge_participation_limit');
    // auth.uid()가 없는 경로(관리자 insert)로 넣어도 NEW.user_id로 세서 거부한다(보안 검토: 세는 대상)
    await expectPgError(
      db.admin.query('insert into public.challenge_participants (challenge_id, user_id) values ($1, $2)', [sixth, u]),
      'challenge_participation_limit',
    );
    const fn = (
      await db.admin.query<{ conf: string[] | null; exec: boolean }>(
        `select p.proconfig as conf,
                has_function_privilege('authenticated', p.oid, 'execute') as exec
           from pg_proc p where p.oid = 'public.challenge_participation_limit()'::regprocedure`,
      )
    ).rows[0]!;
    expect(fn.conf).toContain('search_path=""');
    expect(fn.exec).toBe(false);
  });

  it('CHL-R24: 동시에 참여해도 5개를 넘지 않는다', async () => {
    // PGlite는 연결이 하나라 두 트랜잭션을 실제로 겹쳐 돌릴 수 없다. 그래서 트리거 함수 본문에서
    // 사람 단위 잠금(pg_advisory_xact_lock(hashtext(... user_id ...)))이 세기(count)보다 앞에 있는지 확인한다.
    // 잠금을 먼저 잡아야 같은 사람의 두 참여가 차례로 세어져, 둘 다 "4개"를 보고 6개가 되는 일이 없다.
    const def = (
      await db.admin.query<{ def: string }>(
        `select pg_get_functiondef('public.challenge_participation_limit()'::regprocedure) as def`,
      )
    ).rows[0]!.def;
    const lockAt = def.indexOf('pg_advisory_xact_lock(hashtext');
    const countAt = def.indexOf('count(');
    expect(lockAt).toBeGreaterThan(-1);
    expect(countAt).toBeGreaterThan(-1);
    expect(lockAt).toBeLessThan(countAt);
    expect(def).toMatch(/hashtext\([^)]*new\.user_id/i);
    // 트리거가 challenge_participants insert 앞에 붙어 있다
    expect(
      await count(
        `pg_trigger t where t.tgrelid = 'public.challenge_participants'::regclass
           and t.tgfoid = 'public.challenge_participation_limit()'::regprocedure and not t.tgisinternal`,
        [],
      ),
    ).toBe(1);
  });

  it('CHL-R24: 시작 전 챌린지도 센다', async () => {
    const { owner, gid, u } = await setup();
    for (const cid of await challengesIn(gid, owner, 5, { start_date: '2026-12-01', end_date: '2026-12-31' })) {
      await join(u, cid);
    }
    const sixth = await challengeIn(gid, owner, { start_date: '2026-12-01', end_date: '2026-12-31' });
    await expectPgError(join(u, sixth), 'challenge_participation_limit');
    await expectPgError(
      makeChallenge(db, u, { group_id: gid, start_date: '2026-12-01', end_date: '2026-12-31' }),
      'challenge_participation_limit',
    );
  });

  it('CHL-R24: 나간 방 참여는 세지 않는다', async () => {
    const { owner, gid, u } = await setup();
    for (const cid of await challengesIn(gid, owner, 5)) await join(u, cid);
    const owner2 = await db.createUser({ nickname: '다른방장', onboarded: true });
    const gid2 = await makeGroup(db, owner2, '친구들');
    await acceptInvite(db, u, await makeInvite(db, owner2, gid2));
    const other = await challengeIn(gid2, owner2);
    await expectPgError(join(u, other), 'challenge_participation_limit');
    await leaveGroup(u, gid);
    await join(u, other);
    expect(await isIn(u, other)).toBe(true);
  });

  it('CHL-R24: 이미 나간 방에 남은 참여 행은 세지 않는다', async () => {
    const { owner, gid, u } = await setup();
    const old = await challengesIn(gid, owner, 5);
    await leaveGroup(u, gid);
    // 정리 트리거를 거치지 않고 나간 멤버의 끝나지 않은 참여 행을 남긴다(이 규칙 전에 남은 행 흉내)
    for (const cid of old) {
      await db.admin.query('insert into public.challenge_participants (challenge_id, user_id) values ($1, $2)', [
        cid,
        u,
      ]);
    }
    expect(await count('public.challenge_participants where user_id = $1', [u])).toBe(5);
    const owner2 = await db.createUser({ nickname: '다른방장', onboarded: true });
    const gid2 = await makeGroup(db, owner2, '친구들');
    await acceptInvite(db, u, await makeInvite(db, owner2, gid2));
    const fresh = await challengeIn(gid2, owner2);
    await join(u, fresh);
    expect(await isIn(u, fresh)).toBe(true);
  });

  it('CHL-R24: 이미 참여한 챌린지에 다시 참여해도 거부하지 않는다', async () => {
    const { owner, gid, u } = await setup();
    const ids = await challengesIn(gid, owner, 5);
    for (const cid of ids) await join(u, cid);
    await join(u, ids[0]!);
    expect(await count('public.challenge_participants where user_id = $1', [u])).toBe(5);
  });
});

describe('나가기·내보내기 때 참여 정리', () => {
  it('GRP-R10: 나가면 그 그룹의 끝나지 않은 챌린지 참여도 끝난다', async () => {
    const { owner, gid, u } = await setup();
    const ended = await endedChallengeWith(gid, owner, u);
    await db.setNow(EARLY);
    const endedRecord = await db.insertRecord(u, ended, { capturedAt: kst('2026-11-10 11:00') });
    await db.setNow(NOW);
    const ongoing = await challengeIn(gid, owner);
    const upcoming = await challengeIn(gid, owner, { start_date: '2026-12-01' });
    await join(u, ongoing);
    await join(u, upcoming);
    const ongoingRecord = await db.insertRecord(u, ongoing, { capturedAt: kst('2026-11-23 11:00') });

    await leaveGroup(u, gid);

    expect(await isIn(u, ongoing)).toBe(false);
    expect(await isIn(u, upcoming)).toBe(false);
    // 끝난 챌린지 참여와 기록은 남는다
    expect(await isIn(u, ended)).toBe(true);
    expect(await count('public.records where id in ($1, $2)', [endedRecord, ongoingRecord])).toBe(2);
  });

  it('GRP-R10: 다시 들어와도 예전 참여는 돌아오지 않는다', async () => {
    const { owner, gid, u } = await setup();
    const ongoing = await challengeIn(gid, owner);
    await join(u, ongoing);
    await leaveGroup(u, gid);
    await acceptInvite(db, u, await makeInvite(db, owner, gid));
    expect(await isIn(u, ongoing)).toBe(false);
    // 다시 참여하기는 된다
    await join(u, ongoing);
    expect(await isIn(u, ongoing)).toBe(true);
  });

  it('GRP-R13: 내보내면 그 그룹의 끝나지 않은 챌린지 참여도 끝난다', async () => {
    const { owner, gid, u } = await setup();
    const ended = await endedChallengeWith(gid, owner, u);
    const ongoing = await challengeIn(gid, owner);
    await join(u, ongoing);
    await kick(owner, gid, u);
    expect(await isIn(u, ongoing)).toBe(false);
    expect(await isIn(u, ended)).toBe(true);
  });

  it('GRP-R23: 1대1 방을 나가면 그 방의 끝나지 않은 챌린지 참여도 끝난다', async () => {
    const { owner, gid, u } = await setup();
    const room = await db.as(u, async (q) => {
      const r = await q.query<{ id: string }>('select public.ensure_direct_room($1)::text as id', [owner]);
      return r.rows[0]!.id;
    });
    const cid = await makeChallenge(db, u, { group_id: room });
    await join(owner, cid);
    const elsewhere = await challengeIn(gid, owner);
    await join(u, elsewhere);

    await leaveGroup(u, room);

    expect(await isIn(u, cid)).toBe(false);
    // 남은 사람의 참여와 다른 방 참여는 그대로
    expect(await isIn(owner, cid)).toBe(true);
    expect(await isIn(u, elsewhere)).toBe(true);
  });
});

describe('CHL-R25 끝난 챌린지 되살리기 막기', () => {
  it('CHL-R25: 종료일이 오늘보다 앞이면 만들기 거부', async () => {
    const { gid, u } = await setup();
    await expectPgError(
      makeChallenge(db, u, { group_id: gid, start_date: '2026-11-01', end_date: '2026-11-22' }),
      'challenge_end_in_past',
    );
    expect(await count('public.challenges where group_id = $1', [gid])).toBe(0);
    // 오늘 끝나는 챌린지는 만들 수 있다
    await makeChallenge(db, u, { group_id: gid, start_date: '2026-11-01', end_date: '2026-11-23' });
    expect(await count('public.challenges where group_id = $1', [gid])).toBe(1);
  });

  it('CHL-R25: 끝난 챌린지는 종료일을 바꿀 수 없다', async () => {
    const { owner, gid, u } = await setup();
    await db.setNow(EARLY);
    const cid = await makeChallenge(db, u, { group_id: gid, end_date: '2026-11-15' });
    await db.setNow(NOW);
    await expectPgError(update(u, cid, { end_date: '2026-12-31' }), 'challenge_ended');
    await expectPgError(update(owner, cid, { end_date: '2026-11-14' }), 'challenge_ended');
    const end = async () =>
      (await db.admin.query<{ d: string }>('select end_date::text as d from public.challenges where id = $1', [cid]))
        .rows[0]!.d;
    expect(await end()).toBe('2026-11-15');
    // 종료일을 그대로 두면 제목은 고칠 수 있다(앱은 종료일을 늘 같이 보낸다)
    await update(u, cid, { title: '지난 챌린지', end_date: '2026-11-15' });
    expect(await end()).toBe('2026-11-15');
    expect(
      (await db.admin.query<{ t: string }>('select title as t from public.challenges where id = $1', [cid])).rows[0]!.t,
    ).toBe('지난 챌린지');
  });

  it('CHL-R25: 진행 중 챌린지는 종료일을 늘릴 수 있다', async () => {
    const { gid, u } = await setup();
    const cid = await makeChallenge(db, u, { group_id: gid, end_date: '2026-11-30' });
    await update(u, cid, { end_date: '2027-01-31' });
    expect(
      (await db.admin.query<{ d: string }>('select end_date::text as d from public.challenges where id = $1', [cid]))
        .rows[0]!.d,
    ).toBe('2027-01-31');
  });
});

describe('마이그레이션 정리', () => {
  it('CHL-R24: 마이그레이션은 이미 나간 멤버의 끝나지 않은 참여 행을 지운다', async () => {
    const old = await createTestDb({ stopBefore: '20261123000806' });
    try {
      await old.setNow(NOW);
      const owner = await old.createUser({ nickname: '방장', onboarded: true });
      const gid = await makeGroup(old, owner);
      const u = await addMember(old, gid, owner, '참여자');
      await old.setNow(EARLY);
      const ended = await makeChallenge(old, owner, { group_id: gid, end_date: '2026-11-15' });
      await old.as(u, (q) => q.query('select public.join_challenge($1)', [ended]));
      await old.setNow(NOW);
      const ongoing = await makeChallenge(old, owner, { group_id: gid });
      await old.as(u, (q) => q.query('select public.join_challenge($1)', [ongoing]));
      await old.as(u, (q) => q.query('select public.leave_group($1)', [gid]));
      const rows = async () =>
        (
          await old.admin.query<{ challenge_id: string }>(
            'select challenge_id::text from public.challenge_participants where user_id = $1',
            [u],
          )
        ).rows.map((r) => r.challenge_id);
      expect((await rows()).sort()).toEqual([ended, ongoing].sort());

      await old.applyRemainingMigrations();

      expect(await rows()).toEqual([ended]);
    } finally {
      await old.close();
    }
  });
});

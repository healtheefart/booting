import { randomUUID } from 'node:crypto';

import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup } from './helpers/fixtures';

// 영상 위 메모(REC-R18, ADR-0032): records.memo 칼럼, check, day_reel·my_day_clips 반환, 수정 불가(REC-R12).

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

/** 메모를 담아 기록한다(사용자 권한, 규칙 경로). 촬영 1분 뒤에 올라간 것처럼 시각을 맞춘다. */
async function insertWithMemo(uid: string, cid: string, capturedAt: string, memo: string | null): Promise<string> {
  await db.setNow(new Date(Date.parse(capturedAt) + 60_000).toISOString());
  const id = randomUUID();
  const g = await db.admin.query<{ group_id: string }>(`select group_id::text from public.challenges where id = $1`, [
    cid,
  ]);
  const prefix = `${g.rows[0]!.group_id}/${cid}/${id}`;
  await db.as(uid, (q) =>
    q.query(
      `insert into public.records (id, challenge_id, duration_ms, captured_at, "values", video_path, thumb_path, memo)
       values ($1, $2, 3000, $3, '{}'::jsonb, $4, $5, $6)`,
      [id, cid, capturedAt, `${prefix}.mp4`, `${prefix}.jpg`, memo],
    ),
  );
  return id;
}

async function setup() {
  await db.setNow(kst('2026-11-20 12:00'));
  const owner = await db.createUser({ onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid });
  const m = await addMember(db, gid, owner);
  await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
  return { owner, gid, cid, m };
}

const memoOf = async (viewer: string, id: string) =>
  (await db.as(viewer, (q) => q.query<{ memo: string | null }>('select memo from public.records where id = $1', [id])))
    .rows;

describe('영상 위 메모', () => {
  it('REC-R18: memo 40자 넘거나 공백뿐이면 records INSERT 거부', async () => {
    const { owner, cid } = await setup();
    const at = (h: number) => kst(`2026-11-21 ${String(h).padStart(2, '0')}:00`);
    expect(await pgErrorCode(insertWithMemo(owner, cid, at(8), '가'.repeat(41)))).toBe('23514');
    expect(await pgErrorCode(insertWithMemo(owner, cid, at(9), '   '))).toBe('23514');
    expect(await pgErrorCode(insertWithMemo(owner, cid, at(10), ''))).toBe('23514');
    expect(await pgErrorCode(insertWithMemo(owner, cid, at(11), ' \n\t '))).toBe('23514');
    // 40자(한글)와 메모 없음(null)은 저장된다.
    const full = await insertWithMemo(owner, cid, at(12), '가'.repeat(40));
    const none = await insertWithMemo(owner, cid, at(13), null);
    expect(await memoOf(owner, full)).toEqual([{ memo: '가'.repeat(40) }]);
    expect(await memoOf(owner, none)).toEqual([{ memo: null }]);
  });

  it('REC-R18: memo는 같은 그룹 멤버만 읽고 다른 그룹은 0행', async () => {
    const { owner, cid, m } = await setup();
    const id = await insertWithMemo(owner, cid, kst('2026-11-21 09:00'), '오늘도 했다');
    expect(await memoOf(m, id)).toEqual([{ memo: '오늘도 했다' }]);
    const outsider = await db.createUser({ onboarded: true });
    await makeGroup(db, outsider, '남의 집');
    expect(await memoOf(outsider, id)).toEqual([]);
    const anon = await db.as(null, (q) => q.query('select memo from public.records where id = $1', [id]));
    expect(anon.rows).toEqual([]);
  });

  it('REC-R12: 저장된 records.memo는 바꿀 수 없음', async () => {
    const { owner, cid, m } = await setup();
    const id = await insertWithMemo(owner, cid, kst('2026-11-21 09:00'), '처음 메모');
    for (const uid of [owner, m]) {
      const u = await db.as(uid, (q) => q.query(`update public.records set memo = '바꾼 메모' where id = $1`, [id]));
      expect(u.affectedRows).toBe(0);
    }
    const r = await db.admin.query<{ memo: string }>('select memo from public.records where id = $1', [id]);
    expect(r.rows).toEqual([{ memo: '처음 메모' }]);
  });

  it('REC-R18: day_reel·my_day_clips가 memo를 돌려줌', async () => {
    const { owner, cid, m } = await setup();
    const a = await insertWithMemo(owner, cid, kst('2026-11-21 08:00'), '아침');
    const b = await insertWithMemo(owner, cid, kst('2026-11-21 09:00'), null);
    const reel = await db.as(m, (q) =>
      q.query<{ record_id: string; memo: string | null }>(
        `select record_id::text as record_id, memo from public.day_reel($1, $2, '2026-11-21'::date)`,
        [cid, owner],
      ),
    );
    expect(reel.rows).toEqual([
      { record_id: a, memo: '아침' },
      { record_id: b, memo: null },
    ]);
    const clips = await db.as(owner, (q) =>
      q.query<{ record_id: string; memo: string | null }>(
        `select record_id::text as record_id, memo from public.my_day_clips('2026-11-21'::date)`,
      ),
    );
    expect(clips.rows).toEqual([
      { record_id: a, memo: '아침' },
      { record_id: b, memo: null },
    ]);
  });

  it("REC-R18: day_reel은 invoker, my_day_clips는 definer·본인 기록만, 둘 다 search_path ''·anon 실행 거부 그대로", async () => {
    const r = await db.admin.query<{ proname: string; secdef: boolean; config: string[] | null; args: string }>(
      `select p.proname, p.prosecdef as secdef, p.proconfig as config, pg_get_function_identity_arguments(p.oid) as args
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('day_reel', 'my_day_clips')
        order by p.proname`,
    );
    expect(r.rows).toEqual([
      {
        proname: 'day_reel',
        secdef: false,
        config: ['search_path=""'],
        args: 'p_challenge_id uuid, p_user_id uuid, p_day_key date',
      },
      { proname: 'my_day_clips', secdef: true, config: ['search_path=""'], args: 'p_day date' },
    ]);

    const { owner, cid, m } = await setup();
    await insertWithMemo(owner, cid, kst('2026-11-21 09:00'), '남의 메모');
    // definer라도 본인 기록만: 같은 그룹 멤버 m의 그날 클립에 owner의 기록(메모)이 나오지 않는다.
    const mine = await db.as(m, (q) => q.query(`select memo from public.my_day_clips('2026-11-21'::date)`));
    expect(mine.rows).toEqual([]);

    const calls = [
      `select * from public.day_reel('${cid}'::uuid, '${owner}'::uuid, '2026-11-21'::date)`,
      `select * from public.my_day_clips('2026-11-21'::date)`,
    ];
    for (const sql of calls) {
      expect(await pgErrorCode(db.as(null, (q) => q.query(sql)))).toBe('42501');
    }
  });
});

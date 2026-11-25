import { randomUUID } from 'node:crypto';

import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { kst, makeChallenge, recordAt } from './helpers/fixtures';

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

type PageRow = {
  record_id: string;
  challenge_id: string;
  group_id: string;
  group_name: string;
  title: string;
  custom_title: string | null;
  icon: string | null;
  captured_at: string;
  day_key: string;
  values: Record<string, unknown>;
  fields: { key: string; label: string; kind: string; unit: string | null; sort_order: number }[];
  thumb_path: string | null;
};

type MonthRow = { day_key: string; challenge_id: string; icon: string | null; record_count: number };

type ClipRow = {
  record_id: string;
  challenge_id: string;
  group_id: string;
  group_name: string;
  title: string;
  custom_title: string | null;
  icon: string | null;
  captured_at: string;
  values: Record<string, unknown>;
  fields: unknown;
  video_path: string | null;
  thumb_path: string | null;
  duration_ms: number;
  video_expired: boolean;
};

const page = async (uid: string, cursor: { at: string; id: string } | null, limit: number) =>
  (
    await db.as(uid, (q) =>
      q.query<PageRow>(
        `select record_id::text, challenge_id::text, group_id::text, group_name, title, custom_title, icon,
                captured_at::text, day_key::text, "values", fields, thumb_path
           from public.my_records_page($1::timestamptz, $2::uuid, $3)`,
        [cursor?.at ?? null, cursor?.id ?? null, limit],
      ),
    )
  ).rows;

const month = async (uid: string, m: string) =>
  (
    await db.as(uid, (q) =>
      q.query<MonthRow>(
        `select day_key::text, challenge_id::text, icon, record_count from public.my_records_by_month($1::date)`,
        [m],
      ),
    )
  ).rows;

const clips = async (uid: string, day: string) =>
  (
    await db.as(uid, (q) =>
      q.query<ClipRow>(
        `select record_id::text, challenge_id::text, group_id::text, group_name, title, custom_title, icon,
                captured_at::text, "values", fields, video_path, thumb_path, duration_ms, video_expired
           from public.my_day_clips($1::date)`,
        [day],
      ),
    )
  ).rows;

/** 전체 페이지를 끝까지 넘긴다 */
async function allPages(uid: string, limit: number): Promise<PageRow[][]> {
  const pages: PageRow[][] = [];
  let cursor: { at: string; id: string } | null = null;
  for (let i = 0; i < 20; i += 1) {
    const rows = await page(uid, cursor, limit);
    if (rows.length === 0) break;
    pages.push(rows);
    const last = rows[rows.length - 1]!;
    cursor = { at: last.captured_at, id: last.record_id };
  }
  return pages;
}

/**
 * 사용자 A·B, 그룹 G1(A 방장, B 멤버)·G2(B 방장, A 멤버).
 * c1: G1 챌린지(A·B 참여), c2: G2 챌린지(A 참여).
 */
async function setup(opts: { c1Icon?: string | null } = {}) {
  await db.setNow(kst('2026-11-20 12:00'));
  const a = await db.createUser({ onboarded: true });
  const b = await db.createUser({ onboarded: true });
  const g1 = await db.seedGroup(a, [b], '우리집');
  const g2 = await db.seedGroup(b, [a], '친구들');
  const c1 = await makeChallenge(db, a, {
    group_id: g1,
    type: 'budget',
    title: '용돈 아끼기',
    icon: opts.c1Icon === undefined ? '💰' : opts.c1Icon,
    goal_value: null,
    budget_amount: 100000,
    fields: [
      { key: 'memo', label: '메모', kind: 'text', required: false },
      { key: 'amount', label: '금액', kind: 'number', unit: '원', required: true },
    ],
    metric_field_key: 'amount',
  });
  const c2 = await makeChallenge(db, b, { group_id: g2, title: '걷기', icon: '🚶' });
  await db.as(b, (q) => q.query('select public.join_challenge($1)', [c1]));
  await db.as(a, (q) => q.query('select public.join_challenge($1)', [c2]));
  return { a, b, g1, g2, c1, c2 };
}

describe('my_records RPC', () => {
  it('MY-R1: 세 RPC 모두 A의 기록만, 같은 그룹 B의 기록은 없음', async () => {
    const { a, b, c1 } = await setup();
    const mine = await recordAt(db, a, c1, kst('2026-11-21 09:00'), { amount: 1000 });
    await recordAt(db, b, c1, kst('2026-11-21 10:00'), { amount: 2000 });
    expect((await page(a, null, 50)).map((r) => r.record_id)).toEqual([mine]);
    expect((await month(a, '2026-11-01')).map((r) => [r.challenge_id, r.record_count])).toEqual([[c1, 1]]);
    expect((await clips(a, '2026-11-21')).map((r) => r.record_id)).toEqual([mine]);
  });

  it('MY-R1: 나간 그룹 기록도 포함', async () => {
    const { a, g2, c2 } = await setup();
    const id = await recordAt(db, a, c2, kst('2026-11-21 09:00'));
    await db.as(a, (q) => q.query('select public.leave_group($1)', [g2]));
    expect((await page(a, null, 50)).map((r) => r.record_id)).toEqual([id]);
    expect((await month(a, '2026-11-01')).map((r) => r.challenge_id)).toEqual([c2]);
    expect((await clips(a, '2026-11-21')).map((r) => r.record_id)).toEqual([id]);
  });

  it('MY-R1: 다른 user_id를 받는 인자가 없음', async () => {
    // 입력 인자 전체(이름·타입)를 정확히 비교한다. 오버로드가 생겨도 행 수로 잡힌다.
    const r = await db.admin.query<{ proname: string; args: string }>(
      `select p.proname, pg_get_function_identity_arguments(p.oid) as args
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('my_records_page', 'my_records_by_month', 'my_day_clips')
        order by p.proname`,
    );
    expect(r.rows).toEqual([
      { proname: 'my_day_clips', args: 'p_day date' },
      { proname: 'my_records_by_month', args: 'p_month date' },
      {
        proname: 'my_records_page',
        args: 'p_cursor_captured_at timestamp with time zone, p_cursor_id uuid, p_limit integer',
      },
    ]);
  });

  it('MY-R1: anon은 세 RPC를 부를 수 없음', async () => {
    const calls = [
      `select * from public.my_records_page(null, null, 10)`,
      `select * from public.my_records_by_month('2026-11-01'::date)`,
      `select * from public.my_day_clips('2026-11-21'::date)`,
    ];
    for (const sql of calls) {
      expect(await pgErrorCode(db.as(null, (q) => q.query(sql)))).toBe('42501');
    }
  });

  it('MY-R2: 25건을 limit 10으로 세 번 넘기면 25건 중복·누락 없이 최신순', async () => {
    const { a, c1, c2 } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      const at = new Date(Date.parse(kst('2026-11-21 05:00')) + i * 10 * 60_000).toISOString();
      ids.push(await recordAt(db, a, i % 2 === 0 ? c1 : c2, at, i % 2 === 0 ? { amount: 100 } : {}));
    }
    const pages = await allPages(a, 10);
    expect(pages.map((p) => p.length)).toEqual([10, 10, 5]);
    expect(pages.flat().map((r) => r.record_id)).toEqual([...ids].reverse());
  });

  it('MY-R2: 같은 captured_at 두 건도 커서로 빠지지 않음', async () => {
    const { a, c1, c2 } = await setup();
    const at = kst('2026-11-21 09:00');
    await db.setNow(new Date(Date.parse(at) + 60_000).toISOString());
    const x = await db.insertRecord(a, c1, { capturedAt: at, values: { amount: 1 } });
    const y = await db.insertRecord(a, c2, { capturedAt: at });
    const earlier = await recordAt(db, a, c2, kst('2026-11-21 08:00'));
    const pages = await allPages(a, 1);
    const got = pages.flat().map((r) => r.record_id);
    expect(got).toHaveLength(3);
    expect(new Set(got.slice(0, 2))).toEqual(new Set([x, y]));
    expect(got[2]).toBe(earlier);
  });

  it('MY-R2: custom_title·icon·group_name·fields 포함', async () => {
    const { a, g1, c1 } = await setup();
    await db.as(a, (q) => q.query(`select public.set_custom_title($1, '내 용돈')`, [c1]));
    const id = await recordAt(db, a, c1, kst('2026-11-21 09:00'), { amount: 3000, memo: '커피' });
    const [row] = await page(a, null, 10);
    expect(row).toMatchObject({
      record_id: id,
      challenge_id: c1,
      group_id: g1,
      group_name: '우리집',
      title: '용돈 아끼기',
      custom_title: '내 용돈',
      icon: '💰',
      day_key: '2026-11-21',
      values: { amount: 3000, memo: '커피' },
    });
    expect(row!.thumb_path).toBe(`${g1}/${c1}/${id}.jpg`);
    expect(row!.fields).toEqual([
      { key: 'memo', label: '메모', kind: 'text', unit: null, sort_order: 0 },
      { key: 'amount', label: '금액', kind: 'number', unit: '원', sort_order: 1 },
    ]);
  });

  it('MY-R2: 같은 챌린지 B의 custom_title은 A 결과에 나오지 않고 행이 늘지 않음', async () => {
    const { a, b, c1 } = await setup();
    await db.as(b, (q) => q.query(`select public.set_custom_title($1, '쟤 거')`, [c1]));
    const id = await recordAt(db, a, c1, kst('2026-11-21 09:00'), { amount: 1 });
    const rows = await page(a, null, 50);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ record_id: id, custom_title: null });
    const day = await clips(a, '2026-11-21');
    expect(day).toHaveLength(1);
    expect(day[0]).toMatchObject({ record_id: id, custom_title: null });
  });

  it('MY-R3: 한 날 챌린지 2개(기록 3건, 1건)면 행 2개, record_count 3과 1', async () => {
    const { a, c1, c2 } = await setup();
    await recordAt(db, a, c2, kst('2026-11-21 08:00'));
    await recordAt(db, a, c1, kst('2026-11-21 09:00'), { amount: 1 });
    await recordAt(db, a, c2, kst('2026-11-21 10:00'));
    await recordAt(db, a, c2, kst('2026-11-21 11:00'));
    expect(await month(a, '2026-11-15')).toEqual([
      { day_key: '2026-11-21', challenge_id: c2, icon: '🚶', record_count: 3 },
      { day_key: '2026-11-21', challenge_id: c1, icon: '💰', record_count: 1 },
    ]);
  });

  it('MY-R3: 03:59 기록은 전날 칸, 04:01은 당일', async () => {
    const { a, c2 } = await setup();
    await recordAt(db, a, c2, kst('2026-11-22 03:59'));
    await recordAt(db, a, c2, kst('2026-11-22 04:01'));
    expect((await month(a, '2026-11-01')).map((r) => [r.day_key, r.record_count])).toEqual([
      ['2026-11-21', 1],
      ['2026-11-22', 1],
    ]);
  });

  it('MY-R3: 달 경계(12/1 03:59 KST 기록은 11월 조회에 나옴)', async () => {
    const { a, c2 } = await setup();
    await recordAt(db, a, c2, kst('2026-12-01 03:59'));
    await recordAt(db, a, c2, kst('2026-12-01 04:01'));
    expect((await month(a, '2026-11-01')).map((r) => r.day_key)).toEqual(['2026-11-30']);
    expect((await month(a, '2026-12-01')).map((r) => r.day_key)).toEqual(['2026-12-01']);
  });

  it('MY-R3: 아이콘 null이면 icon null', async () => {
    const { a, c1 } = await setup({ c1Icon: null });
    await recordAt(db, a, c1, kst('2026-11-21 09:00'), { amount: 1 });
    expect(await month(a, '2026-11-01')).toEqual([
      { day_key: '2026-11-21', challenge_id: c1, icon: null, record_count: 1 },
    ]);
  });

  it('MY-R4/R5: my_day_clips는 여러 챌린지를 captured_at 오름차순으로', async () => {
    const { a, g1, g2, c1, c2 } = await setup();
    const late = await recordAt(db, a, c1, kst('2026-11-21 20:00'), { amount: 5 });
    const early = await recordAt(db, a, c2, kst('2026-11-21 08:00'));
    const mid = await recordAt(db, a, c1, kst('2026-11-21 12:00'), { amount: 7 });
    await recordAt(db, a, c2, kst('2026-11-22 08:00')); // 다른 날
    const rows = await clips(a, '2026-11-21');
    expect(rows.map((r) => r.record_id)).toEqual([early, mid, late]);
    expect(rows[0]).toMatchObject({
      challenge_id: c2,
      group_id: g2,
      group_name: '친구들',
      title: '걷기',
      icon: '🚶',
      video_path: `${g2}/${c2}/${early}.mp4`,
      thumb_path: `${g2}/${c2}/${early}.jpg`,
      duration_ms: 3000,
      video_expired: false,
    });
    expect(rows[1]).toMatchObject({ challenge_id: c1, group_id: g1, values: { amount: 7 } });
  });

  it('MY-R5: my_day_clips 03:59는 전날', async () => {
    const { a, c2 } = await setup();
    const night = await recordAt(db, a, c2, kst('2026-11-22 03:59'));
    const morning = await recordAt(db, a, c2, kst('2026-11-22 04:01'));
    expect((await clips(a, '2026-11-21')).map((r) => r.record_id)).toEqual([night]);
    expect((await clips(a, '2026-11-22')).map((r) => r.record_id)).toEqual([morning]);
  });

  it('MY-R5: video_path null이면 video_expired true', async () => {
    const { a, c2 } = await setup();
    const id = await recordAt(db, a, c2, kst('2026-11-21 09:00'));
    await db.admin.query('update public.records set video_path = null, media_expired_at = now() where id = $1', [id]);
    expect(await clips(a, '2026-11-21')).toEqual([
      expect.objectContaining({ record_id: id, video_path: null, video_expired: true }),
    ]);
  });

  it('MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가', async () => {
    const { a, b, g2, c2 } = await setup();
    const mine = `${g2}/${c2}/${randomUUID()}.mp4`;
    const theirs = `${g2}/${c2}/${randomUUID()}.mp4`;
    await db.admin.query(
      `insert into storage.objects (bucket_id, name, owner) values ('records', $1, $2), ('records', $3, $4)`,
      [mine, a, theirs, b],
    );
    const sees = async (uid: string | null, name: string) =>
      (
        await db.as(uid, (q) =>
          q.query(`select 1 from storage.objects where bucket_id = 'records' and name = $1`, [name]),
        )
      ).rows.length;
    await db.as(a, (q) => q.query('select public.leave_group($1)', [g2]));
    expect(await sees(a, mine)).toBe(1);
    expect(await sees(a, theirs)).toBe(0);
    // 남아 있는 멤버 B는 그대로 둘 다 읽고, 그룹 밖 사람·anon은 A의 영상도 못 읽는다.
    expect(await sees(b, mine)).toBe(1);
    expect(await sees(b, theirs)).toBe(1);
    const outsider = await db.createUser({ onboarded: true });
    expect(await sees(outsider, mine)).toBe(0);
    expect(await sees(null, mine)).toBe(0);
  });
});

/**
 * 신고·자동 숨김(08-social, M5 Task 6, ADR-0013). SOC-R4, R5, R14
 * 신고한 기록·댓글·메시지는 신고한 사람에게 바로, 계속 숨긴다(결정 #20). 사용자 신고는 숨기지 않는다.
 * 서로 다른 3명이 신고하면 hidden_contents에 넣어 그룹 전체에서 숨긴다. 운영자 알림 깨우기는 pg_net이 없으면 건너뛴다.
 * 시각은 2026-11-23 12:00 KST 기준으로 고정한다(기본 챌린지 기간 11/01~12/31 안).
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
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

const NOW = kst('2026-11-23 12:00');

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });
const join = (uid: string, cid: string) => db.as(uid, (q) => q.query('select public.join_challenge($1)', [cid]));
const report = (uid: string, type: string, id: string, reason = 'spam', detail: string | null = null) =>
  db.as(uid, (q) => q.query('select public.report_content($1, $2, $3, $4)', [type, id, reason, detail]));

/** a(방장)·b(작성자)·c·d·e가 한 그룹. b가 기록·댓글·메시지를 하나씩 남겼다 */
async function setup() {
  await db.setNow(NOW);
  const a = await onboarded('신고자1');
  const b = await onboarded('작성자');
  const c = await onboarded('신고자2');
  const d = await onboarded('신고자3');
  const e = await onboarded('구경꾼');
  const gid = await db.seedGroup(a, [b, c, d, e], '우리집');
  const cid = await makeChallenge(db, a, { group_id: gid, title: '헬스 30일', ranking_enabled: true });
  await join(b, cid);
  const rec = await recordAt(db, b, cid, kst('2026-11-23 09:00'));
  await db.setNow(NOW);
  const com = await db.as(b, async (q) => {
    const r = await q.query<{ id: string }>(
      "select public.add_comment(null, 'record', $1, null, null, null, '좋아요')::text as id",
      [rec],
    );
    return r.rows[0]!.id;
  });
  const msg = randomUUID();
  await db.as(b, (q) =>
    q.query(`insert into public.messages (id, group_id, sender_id, type, body) values ($1, $2, $3, 'text', '안녕')`, [
      msg,
      gid,
      b,
    ]),
  );
  return { a, b, c, d, e, gid, cid, rec, com, msg };
}

const count = async (viewer: string, sql: string, id: string) =>
  (await db.as(viewer, (q) => q.query<{ n: number }>(sql, [id]))).rows[0]!.n;
const recordCount = (viewer: string, id: string) =>
  count(viewer, 'select count(*)::int as n from public.records where id = $1', id);
const commentCount = (viewer: string, id: string) =>
  count(viewer, 'select count(*)::int as n from public.comments where id = $1', id);
const messageCount = (viewer: string, id: string) =>
  count(viewer, 'select count(*)::int as n from public.messages where id = $1', id);
const chatCount = (viewer: string, id: string) =>
  count(viewer, 'select count(*)::int as n from public.chat_messages where id = $1', id);

const hiddenRows = async () =>
  (
    await db.admin.query<{ target_type: string; target_id: string; reason: string }>(
      'select target_type, target_id::text as target_id, reason from public.hidden_contents order by target_type, target_id',
    )
  ).rows;
const clearHidden = () => db.admin.query('delete from public.hidden_contents');

describe('신고한 사람에게 숨김(SOC-R5)', () => {
  it('SOC-R5: 신고 후 신고한 사람의 records·messages·comments에서 대상 0행, 다른 사람은 그대로', async () => {
    const { a, c, rec, com, msg } = await setup();
    expect(await recordCount(a, rec)).toBe(1);
    expect(await commentCount(a, com)).toBe(1);
    expect(await messageCount(a, msg)).toBe(1);

    await report(a, 'record', rec);
    await report(a, 'comment', com, 'abuse');
    await report(a, 'message', msg, 'other', '광고 링크를 계속 보내요');

    expect(await recordCount(a, rec)).toBe(0);
    expect(await commentCount(a, com)).toBe(0);
    expect(await messageCount(a, msg)).toBe(0);
    // 채팅 조회용 view도 messages RLS를 따른다(security_invoker)
    expect(await chatCount(a, msg)).toBe(0);

    expect(await recordCount(c, rec)).toBe(1);
    expect(await commentCount(c, com)).toBe(1);
    expect(await messageCount(c, msg)).toBe(1);
    expect(await chatCount(c, msg)).toBe(1);
    // 신고 1명으로는 그룹 전체 숨김이 생기지 않는다
    expect(await hiddenRows()).toEqual([]);
  });

  it('SOC-R5: other에 detail 없음·201자 거부', async () => {
    const { a, msg } = await setup();
    await expectPgError(report(a, 'message', msg, 'other', null), 'invalid_report');
    await expectPgError(report(a, 'message', msg, 'other', '   '), 'invalid_report');
    await expectPgError(report(a, 'message', msg, 'other', 'ㄱ'.repeat(201)), 'invalid_report');
    await expectPgError(report(a, 'message', msg, 'spam', 'ㄱ'.repeat(201)), 'invalid_report');
    await expectPgError(report(a, 'message', msg, 'hate', null), 'invalid_report');
    await expectPgError(report(a, 'group', msg, 'spam', null), 'invalid_report');
    expect(await messageCount(a, msg)).toBe(1);

    // 200자는 받는다
    await report(a, 'message', msg, 'other', 'ㄱ'.repeat(200));
    expect(await messageCount(a, msg)).toBe(0);

    // 표 제약도 같은 규칙을 지킨다(RPC를 거치지 않은 쓰기)
    const direct = (reason: string, detail: string | null) =>
      pgErrorCode(
        db.admin.query(
          `insert into public.reports (reporter_id, target_type, target_id, reason, detail)
           values ($1, 'message', $2, $3, $4)`,
          [a, randomUUID(), reason, detail],
        ),
      );
    expect(await direct('other', null)).toBe('23514');
    expect(await direct('other', ' ')).toBe('23514');
    expect(await direct('spam', 'ㄱ'.repeat(201))).toBe('23514');
  });

  it('SOC-R5: 같은 사람 두 번 신고는 1건', async () => {
    const { a, rec } = await setup();
    await report(a, 'record', rec, 'spam');
    await report(a, 'record', rec, 'violence');
    const r = await db.admin.query<{ n: number }>(
      `select count(*)::int as n from public.reports where reporter_id = $1 and target_id = $2`,
      [a, rec],
    );
    expect(r.rows[0]!.n).toBe(1);
  });

  it('SOC-R5: 남의 reports select 0행', async () => {
    const { a, c, rec } = await setup();
    await report(a, 'record', rec, 'spam');
    const mine = async (uid: string) =>
      (await db.as(uid, (q) => q.query<{ n: number }>('select count(*)::int as n from public.reports'))).rows[0]!.n;
    expect(await mine(a)).toBe(1);
    expect(await mine(c)).toBe(0);
    // 넣기는 RPC로만 한다
    expect(
      await pgErrorCode(
        db.as(c, (q) =>
          q.query(
            `insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'record', $2, 'spam')`,
            [c, rec],
          ),
        ),
      ),
    ).toBe('42501');
  });
});

describe('자동 숨김(SOC-R14)', () => {
  it('SOC-R14: 서로 다른 3명째 신고에 hidden_contents 생성, 그룹 전체 조회에서 빠짐', async () => {
    const { a, b, c, d, e, rec, com, msg } = await setup();
    await report(a, 'record', rec);
    await report(a, 'record', rec); // 같은 사람의 두 번째 신고는 세지 않는다
    await report(c, 'record', rec);
    expect(await hiddenRows()).toEqual([]);
    expect(await recordCount(e, rec)).toBe(1);

    await report(d, 'record', rec, 'sexual');
    expect(await hiddenRows()).toEqual([{ target_type: 'record', target_id: rec, reason: 'auto_report' }]);
    for (const viewer of [a, c, d, e]) expect(await recordCount(viewer, rec)).toBe(0);
    // 주인 본인은 계속 본다(2026-12-01 결정, 아래 SOC-R14 주인 테스트)
    expect(await recordCount(b, rec)).toBe(1);

    for (const uid of [a, c, d]) await report(uid, 'comment', com, 'abuse');
    for (const uid of [a, c, d]) await report(uid, 'message', msg, 'abuse');
    expect(await commentCount(e, com)).toBe(0);
    expect(await messageCount(e, msg)).toBe(0);
    expect(await chatCount(e, msg)).toBe(0);
    expect(await commentCount(b, com)).toBe(1);
    expect(await messageCount(b, msg)).toBe(1);
    expect(await chatCount(b, msg)).toBe(1);
    expect((await hiddenRows()).map((h) => h.target_type).sort()).toEqual(['comment', 'message', 'record']);
    await clearHidden();
  });

  it('SOC-R14: user 대상 신고는 숨김을 만들지 않음', async () => {
    const { a, b, c, d, e, rec } = await setup();
    for (const uid of [a, c, d]) await report(uid, 'user', b, 'abuse');
    expect(await hiddenRows()).toEqual([]);
    const r = await db.admin.query<{ n: number; groups: number }>(
      `select count(*)::int as n, count(group_id)::int as groups from public.reports where target_type = 'user' and target_id = $1`,
      [b],
    );
    expect(r.rows[0]).toEqual({ n: 3, groups: 0 });
    // 사용자 신고는 신고한 사람에게도 그 사람의 콘텐츠를 숨기지 않는다(결정 #20, 숨기려면 차단)
    expect(await recordCount(a, rec)).toBe(1);
    expect(await recordCount(e, rec)).toBe(1);
    // 자기 자신은 신고할 수 없다
    await expectPgError(report(a, 'user', a), 'invalid_report');
  });

  it('SOC-R14: hidden_contents 행을 지우면 다시 보임', async () => {
    const { a, c, d, e, msg } = await setup();
    for (const uid of [a, c, d]) await report(uid, 'message', msg);
    expect(await messageCount(e, msg)).toBe(0);
    // 운영자가 문제없다고 보고 숨김을 푼다(Supabase 대시보드 = service_role)
    await db.asService((q) => q.query(`delete from public.hidden_contents where target_id = $1`, [msg]));
    expect(await messageCount(e, msg)).toBe(1);
    expect(await chatCount(e, msg)).toBe(1);
    // 신고한 사람에게는 계속 숨긴다(SOC-R5)
    expect(await messageCount(a, msg)).toBe(0);
  });
});

/** 기록이 생기면 자동으로 올라간 활동 소식(system, ref_type 'record')의 id */
const activityOf = async (rec: string) =>
  (
    await db.admin.query<{ id: string }>(
      `select id::text as id from public.messages
        where type = 'system' and system_kind = 'activity' and ref_type = 'record' and ref_id = $1`,
      [rec],
    )
  ).rows[0]!.id;

describe('숨긴 기록의 활동 소식(SOC-R5, R14, #198)', () => {
  it('SOC-R5: 기록을 신고하면 신고한 사람 채팅에서 그 기록의 활동 소식도 빠짐, 다른 사람·주인은 그대로', async () => {
    const { a, b, c, rec } = await setup();
    const act = await activityOf(rec);
    expect(await messageCount(a, act)).toBe(1);

    await report(a, 'record', rec);

    expect(await messageCount(a, act)).toBe(0);
    expect(await chatCount(a, act)).toBe(0);
    expect(await messageCount(c, act)).toBe(1);
    expect(await chatCount(c, act)).toBe(1);
    expect(await messageCount(b, act)).toBe(1);
  });

  it('SOC-R14: 기록이 자동 숨김되면 그룹 전체 채팅에서 활동 소식이 빠지고 주인은 계속 봄', async () => {
    const { a, b, c, d, e, rec } = await setup();
    const act = await activityOf(rec);
    for (const uid of [a, c, d]) await report(uid, 'record', rec);

    for (const viewer of [a, c, d, e]) {
      expect(await messageCount(viewer, act)).toBe(0);
      expect(await chatCount(viewer, act)).toBe(0);
    }
    expect(await messageCount(b, act)).toBe(1);
    expect(await chatCount(b, act)).toBe(1);

    // 운영자가 숨김을 풀면 신고하지 않은 사람에게 다시 보인다
    await clearHidden();
    expect(await messageCount(e, act)).toBe(1);
    expect(await messageCount(a, act)).toBe(0);
  });
});

type Nums = { user_id: string; days: number; streak: number };
const progressOf = async (viewer: string, cid: string) =>
  (
    await db.as(viewer, (q) =>
      q.query<Nums>(
        'select user_id::text as user_id, days, streak from public.challenge_progress($1) order by user_id',
        [cid],
      ),
    )
  ).rows;
const rankingOf = async (viewer: string, cid: string) =>
  (
    await db.as(viewer, (q) =>
      q.query<Nums & { rank: number }>(
        'select user_id::text as user_id, rank, days, streak from public.challenge_ranking($1) order by user_id',
        [cid],
      ),
    )
  ).rows;

describe('숨김은 보기만 막는다(SOC-R5, R14, 2026-12-01 결정)', () => {
  it('SOC-R14: 자동 숨김 뒤에도 주인 본인은 자기 기록을 봄', async () => {
    const { a, b, c, d, e, cid, rec, com, msg } = await setup();
    for (const uid of [a, c, d]) {
      await report(uid, 'record', rec);
      await report(uid, 'comment', com);
      await report(uid, 'message', msg);
    }
    expect(await hiddenRows()).toHaveLength(3);
    expect(await recordCount(b, rec)).toBe(1);
    expect(await commentCount(b, com)).toBe(1);
    expect(await messageCount(b, msg)).toBe(1);
    const reel = async (viewer: string) =>
      (
        await db.as(viewer, (q) =>
          q.query<{ n: number }>('select count(*)::int as n from public.day_reel($1, $2, $3::date)', [
            cid,
            b,
            '2026-11-23',
          ]),
        )
      ).rows[0]!.n;
    // 하루 영상 클립은 콘텐츠라 남에게는 숨고, 주인은 본다
    expect(await reel(b)).toBe(1);
    expect(await reel(e)).toBe(0);
    await clearHidden();
  });

  it('SOC-R14: 자동 숨김 뒤에도 challenge_progress·challenge_ranking 숫자는 그대로', async () => {
    const { a, b, c, d, e, cid, rec } = await setup();
    const before = { progress: await progressOf(e, cid), ranking: await rankingOf(e, cid) };
    expect(before.progress.find((r) => r.user_id === b)).toMatchObject({ days: 1, streak: 1 });
    for (const uid of [a, c, d]) await report(uid, 'record', rec);
    expect(await hiddenRows()).toHaveLength(1);
    for (const viewer of [b, e]) {
      expect(await progressOf(viewer, cid)).toEqual(before.progress);
      expect(await rankingOf(viewer, cid)).toEqual(before.ranking);
    }
    // 숫자에서 빠지는 것은 운영자가 지웠을 때뿐
    await db.admin.query('delete from public.records where id = $1', [rec]);
    expect((await progressOf(e, cid)).find((r) => r.user_id === b)).toMatchObject({ days: 0, streak: 0 });
    await clearHidden();
  });

  it('SOC-R5: 신고한 사람의 challenge_progress 숫자는 신고 전과 같음', async () => {
    const { a, b, cid, rec } = await setup();
    const before = await progressOf(a, cid);
    const rankBefore = await rankingOf(a, cid);
    expect(before.find((r) => r.user_id === b)).toMatchObject({ days: 1, streak: 1 });
    await report(a, 'record', rec);
    expect(await recordCount(a, rec)).toBe(0);
    expect(await progressOf(a, cid)).toEqual(before);
    expect(await rankingOf(a, cid)).toEqual(rankBefore);
  });

  it('SOC-R5: 신고로 숨긴 오늘 기록도 nudge_targets의 recorded_today에 반영됨', async () => {
    const { a, b, c, d, e, cid, rec } = await setup();
    const recordedToday = async (viewer: string) =>
      (
        await db.as(viewer, (q) =>
          q.query<{ user_id: string; recorded_today: boolean }>(
            'select user_id::text as user_id, recorded_today from public.nudge_targets($1)',
            [cid],
          ),
        )
      ).rows.find((r) => r.user_id === b)?.recorded_today;
    expect(await recordedToday(a)).toBe(true);
    // 신고자 본인 숨김
    await report(a, 'record', rec);
    expect(await recordCount(a, rec)).toBe(0);
    expect(await recordedToday(a)).toBe(true);
    // 3명 자동 숨김(구경꾼 e 화면)
    await report(c, 'record', rec);
    await report(d, 'record', rec);
    expect(await hiddenRows()).toHaveLength(1);
    expect(await recordCount(e, rec)).toBe(0);
    expect(await recordedToday(e)).toBe(true);
    // 버튼 상태와 send_nudge 판정이 일치한다
    await expectPgError(
      db.as(a, (q) => q.query('select public.send_nudge($1, $2)', [cid, b])),
      'already_recorded',
    );
    await clearHidden();
  });

  it('SOC-R12: 신고와 별개로 차단한 사람 화면에서는 상대 진행률 행이 그대로 빠짐', async () => {
    const { a, b, cid, rec } = await setup();
    await report(a, 'record', rec);
    await db.as(a, (q) => q.query('select public.block_user($1)', [b]));
    expect((await progressOf(a, cid)).map((r) => r.user_id)).not.toContain(b);
  });

  it('SOC-R14: 숨긴 기록도 기록 제한 판정에 그대로 센다', async () => {
    const { a, b, c, d, gid } = await setup();
    const limited = await makeChallenge(db, a, {
      group_id: gid,
      title: '하루 한 번',
      record_limit: { mode: 'per_day', value: 1 },
    });
    await db.as(b, (q) => q.query('select public.join_challenge($1)', [limited]));
    const first = await recordAt(db, b, limited, kst('2026-11-23 10:00'));
    await db.setNow(NOW);
    for (const uid of [a, c, d]) await report(uid, 'record', first);
    expect(await recordCount(a, first)).toBe(0);
    expect(await pgErrorCode(recordAt(db, b, limited, kst('2026-11-23 11:00')))).toBe('P0001');
    await clearHidden();
  });
});

describe('신고 기록 보관(SOC-R13, R14, 2026-12-01 결정)', () => {
  it('SOC-R14: 신고에 대상 작성자가 기록됨', async () => {
    const { a, b, rec, com, msg } = await setup();
    await report(a, 'record', rec);
    await report(a, 'comment', com);
    await report(a, 'message', msg);
    await report(a, 'user', b);
    const r = await db.admin.query<{ target_type: string; author: string | null }>(
      `select target_type, target_author_id::text as author from public.reports where reporter_id = $1 order by target_type`,
      [a],
    );
    expect(r.rows).toEqual([
      { target_type: 'comment', author: b },
      { target_type: 'message', author: b },
      { target_type: 'record', author: b },
      { target_type: 'user', author: b },
    ]);
  });

  it('SOC-R14: 그룹을 지워도 신고 기록은 남고 group_id만 비워짐', async () => {
    const { a, b, gid, msg } = await setup();
    await report(a, 'message', msg, 'other', '광고');
    // 방장이 그룹을 지운다(GRP-R14)
    await db.as(a, (q) => q.query('select public.delete_group($1)', [gid]));
    const r = await db.admin.query<{ group_id: string | null; author: string | null; reason: string; detail: string }>(
      `select group_id::text as group_id, target_author_id::text as author, reason, detail
         from public.reports where target_id = $1`,
      [msg],
    );
    expect(r.rows).toEqual([{ group_id: null, author: b, reason: 'other', detail: '광고' }]);
  });

  it('SOC-R14: 1년 지난 신고는 purge_old_reports로 지워짐', async () => {
    const { a, c, rec, msg } = await setup();
    await report(a, 'record', rec); // 2026-11-23 12:00 KST
    await db.setNow(kst('2026-12-01 12:00'));
    await report(c, 'message', msg);
    const count = async () =>
      (
        await db.admin.query<{ n: number }>(
          'select count(*)::int as n from public.reports where reporter_id in ($1, $2)',
          [a, c],
        )
      ).rows[0]!.n;
    // 첫 신고에서 아직 1년이 지나지 않음 → 그대로
    await db.setNow(kst('2027-11-23 11:59'));
    await db.asService((q) => q.query('select public.purge_old_reports()'));
    expect(await count()).toBe(2);
    // 1년이 지나면 그 신고만 지운다
    await db.setNow(kst('2027-11-23 12:01'));
    // 같은 DB를 쓰는 앞 테스트의 신고(모두 2026-11-23)도 함께 지워진다. 돌려준 건수는 1년 지난 행 수와 같다.
    const old = await db.admin.query<{ n: number }>(
      `select count(*)::int as n from public.reports where created_at < $1::timestamptz - interval '1 year'`,
      [kst('2027-11-23 12:01')],
    );
    expect(old.rows[0]!.n).toBeGreaterThanOrEqual(1);
    const r = await db.asService((q) => q.query<{ n: number }>('select public.purge_old_reports() as n'));
    expect(r.rows[0]!.n).toBe(old.rows[0]!.n);
    expect(await count()).toBe(1);
  });

  it('SOC-R14: authenticated는 purge_old_reports를 실행할 수 없음', async () => {
    const { a } = await setup();
    expect(await pgErrorCode(db.as(a, (q) => q.query('select public.purge_old_reports()')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select public.purge_old_reports()')))).toBe('42501');
  });

  it('SOC-R14: register_cron_jobs가 기존 다섯 작업을 모두 두고 신고 정리·운영자 재알림을 더함(PGlite는 0)', async () => {
    const src = fs
      .readFileSync(path.resolve(__dirname, '..', 'migrations', '20261123000414_reports.sql'), 'utf8')
      .replace(/--[^\n]*/g, '');
    for (const name of [
      'send-push-every-minute',
      'notify-media-expiring',
      'care-tick',
      'purge-storage',
      'expire-record-media',
      'purge-old-reports',
      'retry-operator-notices',
    ]) {
      expect(src).toContain(`cron.schedule('${name}'`);
    }
    expect(src).toContain('return 7;');
    expect(src).not.toMatch(/https?:\/\//);
    const n = await db.asService((q) => q.query<{ n: number }>('select public.register_cron_jobs() as n'));
    expect(n.rows[0]!.n).toBe(0);
    const priv = await db.admin.query<{ ok: boolean }>(
      `select has_function_privilege('authenticated', 'public.register_cron_jobs()', 'execute') as ok`,
    );
    expect(priv.rows[0]!.ok).toBe(false);
  });

  it('SOC-R13: 탈퇴하면 그 사람을 가리킨 reports.target_author_id가 비워짐', async () => {
    const { a, b, msg } = await setup();
    await report(a, 'message', msg);
    await report(a, 'user', b);
    await db.asService((q) => q.query('select public.delete_account_data($1)', [b]));
    const r = await db.admin.query<{ target_type: string; author: string | null }>(
      `select target_type, target_author_id::text as author from public.reports where reporter_id = $1 order by target_type`,
      [a],
    );
    expect(r.rows).toEqual([
      { target_type: 'message', author: null },
      { target_type: 'user', author: null },
    ]);
  });
});

describe('신고 숨김 목록(report_hides, SOC-R5, R13, 2026-12-01 결정)', () => {
  const hidesOf = async (uid: string) =>
    (
      await db.admin.query<{ target_type: string; target_id: string }>(
        `select target_type, target_id::text as target_id from public.report_hides where user_id = $1 order by target_type`,
        [uid],
      )
    ).rows;

  it('SOC-R5: 1년 지나 신고 기록이 지워져도 신고한 사람에게 계속 숨김', async () => {
    const { a, e, rec, msg } = await setup();
    await report(a, 'message', msg);
    await report(a, 'record', rec);
    await db.setNow(kst('2027-11-24 12:00'));
    await db.asService((q) => q.query('select public.purge_old_reports()'));
    const left = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.reports where reporter_id = $1',
      [a],
    );
    expect(left.rows[0]!.n).toBe(0);
    expect(await messageCount(a, msg)).toBe(0);
    expect(await recordCount(a, rec)).toBe(0);
    expect(await messageCount(e, msg)).toBe(1);
  });

  it('SOC-R5: report_hides에는 사유·내용이 없음', async () => {
    const { a, b, msg } = await setup();
    const cols = await db.admin.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'report_hides' order by column_name`,
    );
    expect(cols.rows.map((r) => r.column_name)).toEqual(['created_at', 'target_id', 'target_type', 'user_id']);
    await report(a, 'message', msg, 'other', '광고');
    // 사용자 신고는 숨기지 않으므로 목록에 넣지 않는다(결정 #20)
    await report(a, 'user', b);
    expect(await hidesOf(a)).toEqual([{ target_type: 'message', target_id: msg }]);
  });

  it('SOC-R13: 신고한 사람이 탈퇴하면 report_hides 행도 지워짐', async () => {
    const { a, msg, com } = await setup();
    await report(a, 'message', msg);
    await report(a, 'comment', com);
    expect(await hidesOf(a)).toHaveLength(2);
    await db.asService((q) => q.query('select public.delete_account_data($1)', [a]));
    expect(await hidesOf(a)).toEqual([]);
  });

  it('SOC-R5: 남의 report_hides는 볼 수 없음', async () => {
    const { a, c, msg } = await setup();
    await report(a, 'message', msg);
    const visible = async (uid: string) =>
      (await db.as(uid, (q) => q.query<{ n: number }>('select count(*)::int as n from public.report_hides'))).rows[0]!
        .n;
    expect(await visible(a)).toBe(1);
    expect(await visible(c)).toBe(0);
    // 넣기·지우기는 RPC(report_content)만 한다
    expect(
      await pgErrorCode(
        db.as(c, (q) =>
          q.query(`insert into public.report_hides (user_id, target_type, target_id) values ($1, 'message', $2)`, [
            c,
            msg,
          ]),
        ),
      ),
    ).toBe('42501');
    expect(await pgErrorCode(db.as(a, (q) => q.query('delete from public.report_hides')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.report_hides')))).toBe('42501');
  });

  it('SOC-R14: countable_records는 기록 id를 돌려주지 않음', async () => {
    const { a, b, c, d, e, cid, rec } = await setup();
    for (const uid of [a, c, d]) await report(uid, 'record', rec);
    const rows = (
      await db.as(e, (q) =>
        q.query<Record<string, unknown>>('select * from public.countable_records($1, $2)', [cid, b]),
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(['day_key', 'metric', 'row_key']);
    expect(JSON.stringify(rows)).not.toContain(rec);
    await clearHidden();
  });
});

describe('운영자 알림 재시도(SOC-R14, #194)', () => {
  const notifiedAt = async (id: string) =>
    (
      await db.admin.query<{ at: string | null }>(
        `select notified_at::text as at from public.reports where reporter_id = $1`,
        [id],
      )
    ).rows.map((r) => r.at);
  const reportIdOf = async (uid: string) =>
    (await db.admin.query<{ id: string }>(`select id::text as id from public.reports where reporter_id = $1`, [uid]))
      .rows[0]!.id;
  const retry = () =>
    db
      .asService((q) => q.query<{ n: number }>('select public.retry_operator_notices() as n'))
      .then((r) => r.rows[0]!.n);
  const enqueue = (reportId: string, operator: string) =>
    db
      .asService((q) =>
        q.query<{ ok: boolean }>('select public.enqueue_operator_notice($1, $2, $3, $4) as ok', [
          reportId,
          operator,
          '부팅 신고 접수',
          '신고 1건: 메시지 · 스팸 · 11/23 12:00',
        ]),
      )
      .then((r) => r.rows[0]!.ok);
  // 앞 테스트가 남긴 미통보 신고를 모두 알린 것으로 표시해 이 묶음의 건수만 센다
  const settleOthers = () =>
    db.admin.query('update public.reports set notified_at = created_at where notified_at is null');

  it('SOC-R14: 운영자 알림을 보내지 못한 신고는 다음 정리 때 다시 알림', async () => {
    const { a, msg } = await setup();
    await settleOthers();
    await report(a, 'message', msg); // 12:00, PGlite에는 pg_net이 없어 깨우기가 가지 않은 것과 같다
    expect(await notifiedAt(a)).toEqual([null]);
    // 막 들어온 신고는 트리거의 깨우기에 맡긴다(5분 안 지남)
    await db.setNow(kst('2026-11-23 12:04'));
    expect(await retry()).toBe(0);
    // 5분이 지나도 알리지 못했으면 다시 깨운다. 알릴 때까지 마지막 시도에서 5분마다 다시 깨운다
    await db.setNow(kst('2026-11-23 12:06'));
    expect(await retry()).toBe(1);
    await db.setNow(kst('2026-11-23 12:09'));
    expect(await retry()).toBe(0);
    await db.setNow(kst('2026-11-23 12:11'));
    expect(await retry()).toBe(1);
  });

  it('SOC-R14: 재알림은 시도 시각 순으로 돌아 오래된 실패가 새 신고를 막지 않음', async () => {
    const { a, c, msg } = await setup();
    await settleOthers();
    // 계속 실패하는 오래된 신고 50건(한 번도 다시 깨우지 않음)
    for (let i = 0; i < 50; i++) {
      await db.admin.query(
        `insert into public.reports (reporter_id, target_type, target_id, reason, created_at)
         values ($1, 'message', $2, 'spam', $3)`,
        [a, randomUUID(), kst('2026-11-23 11:00')],
      );
    }
    await report(c, 'message', msg); // 12:00, 첫 깨우기 시각이 찍힌다
    const lastAttempt = async () =>
      (
        await db.admin.query<{ at: string | null }>(
          `select last_notify_attempt_at as at from public.reports where reporter_id = $1`,
          [c],
        )
      ).rows[0]!.at ?? '';
    expect(new Date(await lastAttempt()).toISOString()).toBe(kst('2026-11-23 12:00'));
    // 12:06: 시도한 적 없는 오래된 신고가 먼저(한 번에 50건)
    await db.setNow(kst('2026-11-23 12:06'));
    expect(await retry()).toBe(50);
    expect(new Date(await lastAttempt()).toISOString()).toBe(kst('2026-11-23 12:00'));
    // 12:07: 오래된 50건은 방금 시도해서 쉬고, 새 신고 차례가 온다
    await db.setNow(kst('2026-11-23 12:07'));
    expect(await retry()).toBe(1);
    expect(new Date(await lastAttempt()).toISOString()).toBe(kst('2026-11-23 12:07'));
    await settleOthers();
  });

  it('SOC-R14: 만든 지 24시간 지난 신고는 재알림하지 않음', async () => {
    const { a, msg } = await setup();
    await settleOthers();
    await report(a, 'message', msg); // 2026-11-23 12:00
    await db.setNow(kst('2026-11-24 11:59'));
    expect(await retry()).toBe(1);
    // 24시간이 지나면 운영자 확인 기한(SOC-R14)이 지난 것이라 대시보드로 확인한다
    await db.setNow(kst('2026-11-24 12:01'));
    expect(await retry()).toBe(0);
    expect(await notifiedAt(a)).toEqual([null]);
    await settleOthers();
  });

  it('SOC-R14: 이미 알린 신고는 다시 알리지 않음', async () => {
    const { a, msg } = await setup();
    await settleOthers();
    const operator = await onboarded('운영자');
    await report(a, 'message', msg);
    const id = await reportIdOf(a);
    // notify-operator가 운영자 outbox 행을 넣으면서 알림 표시를 남긴다(한 트랜잭션)
    expect(await enqueue(id, operator)).toBe(true);
    const rows = await db.outbox({ userId: operator });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'report',
      group_id: null,
      title: '부팅 신고 접수',
      body: '신고 1건: 메시지 · 스팸 · 11/23 12:00',
      data: { kind: 'report' },
    });
    expect((await notifiedAt(a))[0]).not.toBeNull();
    // 같은 신고를 다시 깨워도(재시도와 겹침) outbox에 또 넣지 않고, 정리 작업도 다시 깨우지 않는다
    expect(await enqueue(id, operator)).toBe(false);
    expect(await db.outbox({ userId: operator })).toHaveLength(1);
    await db.setNow(kst('2026-11-23 13:00'));
    expect(await retry()).toBe(0);
    // 없는 신고(1년 정리로 지워짐 등)는 넣지 않는다
    expect(await enqueue(randomUUID(), operator)).toBe(false);
  });

  it('SOC-R14: authenticated는 신고 재알림 함수를 실행할 수 없음', async () => {
    const { a } = await setup();
    for (const uid of [a, null]) {
      expect(await pgErrorCode(db.as(uid, (q) => q.query('select public.retry_operator_notices()')))).toBe('42501');
      expect(
        await pgErrorCode(
          db.as(uid, (q) =>
            q.query('select public.enqueue_operator_notice($1, $2, $3, $4)', [randomUUID(), a, 't', 'b']),
          ),
        ),
      ).toBe('42501');
    }
    // notified_at은 앱이 바꿀 수 없다(reports update 권한 없음)
    expect(
      await pgErrorCode(
        db.as(a, (q) => q.query('update public.reports set notified_at = now() where reporter_id = $1', [a])),
      ),
    ).toBe('42501');
  });
});

describe('권한(SOC-R4, R14)', () => {
  it('SOC-R4: 비멤버의 report_content는 not_member', async () => {
    const { b, rec, com, msg } = await setup();
    const stranger = await onboarded('다른사람');
    await expectPgError(report(stranger, 'record', rec), 'not_member');
    await expectPgError(report(stranger, 'comment', com), 'not_member');
    await expectPgError(report(stranger, 'message', msg), 'not_member');
    await expectPgError(report(stranger, 'user', b), 'not_member');
    // 없는 대상도 같은 오류(존재 여부를 알려 주지 않는다)
    await expectPgError(report(stranger, 'record', randomUUID()), 'not_member');
    // 로그인하지 않으면 실행 권한이 없다
    expect(
      await pgErrorCode(
        db.as(null, (q) => q.query('select public.report_content($1, $2, $3, $4)', ['record', rec, 'spam', null])),
      ),
    ).toBe('42501');
    const r = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.reports where reporter_id = $1',
      [stranger],
    );
    expect(r.rows[0]!.n).toBe(0);
  });

  it('SOC-R4: 그룹을 나간 사람은 그 그룹 콘텐츠를 신고할 수 없음', async () => {
    const { e, gid, msg } = await setup();
    await db.as(e, (q) => q.query('select public.leave_group($1)', [gid]));
    await expectPgError(report(e, 'message', msg), 'not_member');
  });

  it('SOC-R14: authenticated는 hidden_contents select 0행, insert·delete 거부', async () => {
    const { a, c, d, e, rec } = await setup();
    for (const uid of [a, c, d]) await report(uid, 'record', rec);
    expect(await hiddenRows()).toHaveLength(1);
    // 권한을 회수해 읽기 자체가 거부된다(한 행도 보지 못한다)
    expect(await pgErrorCode(db.as(e, (q) => q.query('select * from public.hidden_contents')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.hidden_contents')))).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(e, (q) =>
          q.query(
            `insert into public.hidden_contents (target_type, target_id, reason) values ('record', $1, 'auto_report')`,
            [randomUUID()],
          ),
        ),
      ),
    ).toBe('42501');
    expect(await pgErrorCode(db.as(e, (q) => q.query('delete from public.hidden_contents')))).toBe('42501');
    expect(await hiddenRows()).toHaveLength(1);
    await clearHidden();
  });

  it('SOC-R14: authenticated는 운영자 알림 깨우기 함수를 실행할 수 없음', async () => {
    const { a } = await setup();
    const kick = (uid: string | null) =>
      pgErrorCode(db.as(uid, (q) => q.query('select public.kick_notify_operator($1)', [randomUUID()])));
    expect(await kick(a)).toBe('42501');
    expect(await kick(null)).toBe('42501');
    // service_role은 부를 수 있고, pg_net·Vault가 없는 곳(PGlite)에서는 아무것도 하지 않는다
    await db.asService((q) => q.query('select public.kick_notify_operator($1)', [randomUUID()]));
    // 트리거 함수도 직접 부를 수 없다
    const priv = await db.admin.query<{ ok: boolean }>(
      `select has_function_privilege('authenticated', 'public.reports_after_insert()', 'execute') as ok`,
    );
    expect(priv.rows[0]!.ok).toBe(false);
  });
});

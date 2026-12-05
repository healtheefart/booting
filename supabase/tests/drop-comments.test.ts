// 댓글 없애기(SOC-R2 없앰, ADR-0035, M7 Task 8). 20261123000703_drop_comments.sql
import { randomUUID } from 'node:crypto';
import { createTestDb, expectPgError, type TestDb } from './helpers/db';
import { addMember, kst, makeChallenge, makeGroup, recordAt } from './helpers/fixtures';

const MIGRATION = '20261123000703';

let db: TestDb;
afterEach(async () => {
  await db.setNow(null);
});
afterAll(async () => {
  await db.close();
});

async function world() {
  await db.setNow(kst('2026-11-20 12:00'));
  const owner = await db.createUser({ onboarded: true });
  const gid = await makeGroup(db, owner);
  const cid = await makeChallenge(db, owner, { group_id: gid });
  const m = await addMember(db, gid, owner);
  await db.as(m, (q) => q.query('select public.join_challenge($1)', [cid]));
  const rid = await recordAt(db, owner, cid, kst('2026-11-21 09:00'));
  const msg = await db.admin.query<{ id: string }>(
    `insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'text', '안녕') returning id::text as id`,
    [gid, owner],
  );
  return { owner, gid, cid, m, rid, mid: msg.rows[0]!.id };
}

const rows = async (table: string, where = 'true') =>
  (
    await db.admin.query<{ target_type: string; target_id: string }>(
      `select target_type, target_id::text as target_id from public.${table} where ${where} order by target_type`,
    )
  ).rows;

describe('댓글 없애기 전 데이터', () => {
  let w: Awaited<ReturnType<typeof world>>;
  let commentId: string;

  beforeAll(async () => {
    db = await createTestDb({ stopBefore: MIGRATION });
    w = await world();
    commentId = (
      await db.as(w.m, (q) =>
        q.query<{ id: string }>(
          "select public.add_comment(null, 'record', $1, null, null, null, '좋아요')::text as id",
          [w.rid],
        ),
      )
    ).rows[0]!.id;
    // 댓글·기록 신고(내 숨김 포함)와 그룹 전체 숨김을 옛 스키마에 남긴다
    for (const [type, id] of [
      ['comment', commentId],
      ['record', w.rid],
    ] as const) {
      await db.as(w.owner, (q) => q.query("select public.report_content($1, $2, 'spam', null)", [type, id]));
      await db.admin.query(
        `insert into public.hidden_contents (target_type, target_id, reason) values ($1, $2, 'test')`,
        [type, id],
      );
    }
    await db.applyRemainingMigrations();
  });

  it('SOC-R5: 댓글 대상 옛 신고·hidden_contents 행이 지워짐', async () => {
    for (const table of ['reports', 'report_hides', 'hidden_contents']) {
      expect(await rows(table)).toEqual([{ target_type: 'record', target_id: w.rid }]);
    }
  });

  it('SOC-R2: comments 테이블이 없음', async () => {
    const r = await db.admin.query<{ t: string | null; add: string | null; del: string | null }>(
      `select to_regclass('public.comments')::text as t,
              to_regprocedure('public.add_comment(uuid, text, uuid, uuid, uuid, date, text)')::text as add,
              to_regprocedure('public.delete_comment(uuid)')::text as del`,
    );
    expect(r.rows[0]).toEqual({ t: null, add: null, del: null });
  });

  it("SOC-R5: target_type 'comment' 신고는 거부", async () => {
    await expectPgError(
      db.as(w.m, (q) => q.query("select public.report_content('comment', $1, 'spam', null)", [randomUUID()])),
      'invalid_report',
    );
    for (const sql of [
      `insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'comment', $2, 'spam')`,
      `insert into public.report_hides (user_id, target_type, target_id) values ($1, 'comment', $2)`,
    ]) {
      await expect(db.admin.query(sql, [w.m, randomUUID()])).rejects.toThrow(/check/);
    }
    await expect(
      db.admin.query(
        `insert into public.hidden_contents (target_type, target_id, reason) values ('comment', $1, 'test')`,
        [randomUUID()],
      ),
    ).rejects.toThrow(/check/);
  });

  it('SOC-R1: 리액션(record·day_reel·message)은 그대로 됨', async () => {
    const toggle = (args: unknown[]) =>
      db.as(w.m, (q) =>
        q.query<{ on: boolean }>("select public.toggle_reaction($1, $2, $3, $4, $5::date, 'heart') as on", args),
      );
    for (const args of [
      ['record', w.rid, null, null, null],
      ['message', w.mid, null, null, null],
      ['day_reel', null, w.owner, w.cid, '2026-11-21'],
    ]) {
      expect((await toggle(args)).rows[0]!.on).toBe(true);
    }
    expect(
      (await db.admin.query<{ n: number }>('select count(*)::int as n from public.reactions where user_id = $1', [w.m]))
        .rows[0]!.n,
    ).toBe(3);
  });

  it('REC-R12: 기록을 지우면 그날 하루 영상 리액션이 지워짐(댓글 없이)', async () => {
    await db.as(w.owner, (q) => q.query('select public.delete_record($1)', [w.rid]));
    expect(
      (
        await db.admin.query<{ n: number }>(
          `select count(*)::int as n from public.reactions where target_type = 'day_reel' and reel_user_id = $1`,
          [w.owner],
        )
      ).rows[0]!.n,
    ).toBe(0);
  });

  it('SOC-R13: 계정 삭제(delete_account_data)가 댓글 없이 끝남', async () => {
    await db.asService((q) => q.query('select public.delete_account_data($1)', [w.m]));
    expect(
      (await db.admin.query<{ n: number }>('select count(*)::int as n from public.profiles where id = $1', [w.m]))
        .rows[0]!.n,
    ).toBe(0);
  });
});

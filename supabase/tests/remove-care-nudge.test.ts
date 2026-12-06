// 챙겨주기·찌르기 걷어 내기(ADR-0033, M8 Task 1). 20261123000801_remove_care_nudge.sql
import { createTestDb, pgErrorCode, type TestDb } from './helpers/db';
import { makeGroup } from './helpers/fixtures';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

describe('ADR-0033: 챙겨주기·찌르기 없앰', () => {
  it('ADR-0033: care_reminders·care_stops·nudges 표가 없다', async () => {
    const r = await db.admin.query<{ a: string | null; b: string | null; c: string | null }>(
      `select to_regclass('public.care_reminders')::text as a,
              to_regclass('public.care_stops')::text as b,
              to_regclass('public.nudges')::text as c`,
    );
    expect(r.rows[0]).toEqual({ a: null, b: null, c: null });
  });

  it('ADR-0033: care_tick·send_nudge 함수가 없다', async () => {
    const r = await db.admin.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and (p.proname like 'care\\_%' or p.proname like '%nudge%'
              or p.proname in ('send_care', 'acknowledge_reminder', 'stop_care_from', 'resume_care_from',
                               'cancel_care', 'end_care_for_member', 'group_members_care_end',
                               'is_active_member', 'is_current_participant'))`,
    );
    expect(r.rows).toEqual([]);
  });

  it('ADR-0033: push_outbox kind는 nudge·care_*를 거부한다', async () => {
    const user = await db.createUser({ onboarded: true });
    const gid = await makeGroup(db, user);
    for (const kind of ['nudge', 'care_reminder', 'care_status']) {
      const code = await pgErrorCode(
        db.admin.query(
          `insert into public.push_outbox (user_id, group_id, kind, title, body, data) values ($1, $2, $3, 't', 'b', '{}')`,
          [user, gid, kind],
        ),
      );
      expect(code).toBe('23514');
    }
    await db.admin.query(
      `insert into public.push_outbox (user_id, group_id, kind, title, body, data) values ($1, $2, 'chat', 't', 'b', '{}')`,
      [user, gid],
    );
  });

  it('ADR-0033: 계정 삭제는 챙겨주기 없이도 끝까지 된다', async () => {
    const user = await db.createUser({ onboarded: true });
    await makeGroup(db, user);
    await db.admin.query('select public.delete_account_data($1)', [user]);
    const r = await db.admin.query('select 1 from public.profiles where id = $1', [user]);
    expect(r.rows).toEqual([]);
  });
});

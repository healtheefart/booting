/** 여러 DB 테스트가 같이 쓰는 준비 함수. 모두 공개 RPC를 사용자 권한으로 부른다. */
import type { TestDb } from './db';

export async function makeGroup(db: TestDb, ownerId: string, name = '우리집'): Promise<string> {
  return db.as(ownerId, async (q) => {
    const r = await q.query<{ id: string }>('select public.create_group($1)::text as id', [name]);
    return r.rows[0]!.id;
  });
}

export async function makeInvite(db: TestDb, uid: string, groupId: string): Promise<string> {
  return db.as(uid, async (q) => {
    const r = await q.query<{ code: string }>('select public.create_invite($1) as code', [groupId]);
    return r.rows[0]!.code;
  });
}

export async function acceptInvite(db: TestDb, uid: string, code: string): Promise<string> {
  return db.as(uid, async (q) => {
    const r = await q.query<{ id: string }>('select public.accept_invite($1)::text as id', [code]);
    return r.rows[0]!.id;
  });
}

/** 그룹 멤버를 하나 더 만든다(초대 → 수락) */
export async function addMember(db: TestDb, groupId: string, inviterId: string, nickname?: string): Promise<string> {
  const uid = await db.createUser({ nickname, onboarded: true });
  await acceptInvite(db, uid, await makeInvite(db, inviterId, groupId));
  return uid;
}

export type ChallengeInput = {
  group_id: string;
  type?: 'proof' | 'budget' | 'accumulate';
  title?: string;
  icon?: string | null;
  start_date?: string;
  end_date?: string;
  goal_value?: number | null;
  budget_amount?: number | null;
  ranking_enabled?: boolean;
  record_limit?: { mode: string; value?: number | null };
  fields?: {
    key: string;
    label: string;
    kind: string;
    unit?: string | null;
    options?: string[] | null;
    required: boolean;
  }[];
  metric_field_key?: string | null;
};

/**
 * 기본값: 인증형, 2026-11-01 ~ 2027-12-31, 목표 10, 제한 없음, 항목 없음.
 * 종료일 기본값은 makeChallenge가 현재 day_key 기준으로 다시 정한다(아래 defaultEndDate, #315).
 */
export function challengePayload(p: ChallengeInput): Record<string, unknown> {
  return {
    type: 'proof',
    title: '헬스 30일',
    start_date: '2026-11-01',
    end_date: '2027-12-31',
    goal_value: 10,
    record_limit: { mode: 'none' },
    fields: [],
    ...p,
  };
}

/**
 * 종료일을 주지 않으면 2027-12-31과 "현재 day_key + 1년" 가운데 늦은 날로 둔다.
 * 실제 시각으로 만드는 테스트가 해가 지나도 지난 종료일 거부(CHL-R25, challenge_end_in_past)에 걸리지 않게 하고,
 * 시각을 2026~2027년으로 고정한 테스트에는 지금까지와 같은 2027-12-31을 준다.
 */
async function defaultEndDate(db: TestDb): Promise<string> {
  const r = await db.admin.query<{ d: string }>(
    `select greatest(date '2027-12-31', (public.current_day_key() + interval '1 year')::date)::text as d`,
  );
  return r.rows[0]!.d;
}

export async function makeChallenge(db: TestDb, uid: string, p: ChallengeInput): Promise<string> {
  const end_date = p.end_date ?? (await defaultEndDate(db));
  return db.as(uid, async (q) => {
    const r = await q.query<{ id: string }>('select public.create_challenge($1::jsonb)::text as id', [
      JSON.stringify(challengePayload({ ...p, end_date })),
    ]);
    return r.rows[0]!.id;
  });
}

/** KST 벽시계 시각('2026-11-23 03:59')을 UTC ISO로 바꾼다 */
export function kst(wall: string): string {
  return new Date(`${wall.replace(' ', 'T')}:00+09:00`).toISOString();
}

/** 촬영 직후(1분 뒤)에 올라간 것처럼 시각을 맞추고 기록한다 */
export async function recordAt(
  db: TestDb,
  uid: string,
  challengeId: string,
  capturedAt: string,
  values: Record<string, unknown> = {},
): Promise<string> {
  await db.setNow(new Date(Date.parse(capturedAt) + 60_000).toISOString());
  return db.insertRecord(uid, challengeId, { capturedAt, values });
}

import { z } from 'zod';

import { memberDisplayName } from '@/src/lib/member-label';
import { dayKeyOf } from '@/src/lib/day-key';
import { fillRatio } from '@/src/lib/fill-ratio';

import { displayTitle } from './display-title';
import { formatNumber, formatProgress } from './progress-label';
import { challengeStrings } from './strings';
import { nextRecordAt, withQueuedRecords, type QueuedRecord } from './record-limit';
import type { ChallengeType, MyRecordTime, ProgressRow, RecordLimit } from './types';

// 챌린지 상세 화면의 읽기 모델(CHL-R6~R9, R13, R16, R17, REC-R7).
// 서버 응답은 zod로 좁혀서 쓴다(생성 타입이 아직 없다). 화면은 이 모듈이 만든 값만 그린다.

// PostgREST는 numeric을 숫자로 주지만, 문자열로 와도 받는다.
const numeric = z.union([z.number(), z.string().transform(Number)]).refine((n) => Number.isFinite(n));

const recordLimitSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('none') }),
  z.object({ mode: z.literal('per_day'), value: z.number() }),
  z.object({ mode: z.literal('interval'), value: z.number() }),
]);

const challengeSchema = z.object({
  id: z.string(),
  group_id: z.string(),
  type: z.enum(['proof', 'budget', 'accumulate']),
  title: z.string(),
  icon: z.string().nullable(),
  start_date: z.string(),
  end_date: z.string(),
  goal_value: numeric.nullable(),
  budget_amount: numeric.nullable(),
  metric_field_id: z.string().nullable(),
  record_limit: recordLimitSchema,
  ranking_enabled: z.boolean(),
});

const fieldSchema = z.object({ id: z.string(), key: z.string(), unit: z.string().nullable() });
const meSchema = z.object({ custom_title: z.string().nullable() });
const progressSchema = z.object({
  user_id: z.string(),
  days: z.number(),
  streak: z.number(),
  rate: numeric.nullable(),
  spent: numeric.nullable(),
  remaining: numeric.nullable(),
  total: numeric.nullable(),
});
const profileSchema = z.object({ id: z.string(), nickname: z.string().nullable(), avatar_url: z.string().nullable() });
const memberSchema = z.object({ user_id: z.string(), left_at: z.string().nullable() });
const todayRecordSchema = z.object({ user_id: z.string() });
const myRecordSchema = z.object({ id: z.string(), captured_at: z.string(), day_key: z.string() });

/** 서버에서 읽은 그대로의 값(아직 검증 전) */
export type RawDetail = {
  challenge: unknown;
  fields: unknown;
  /** 내 참여 행. 참여하지 않았으면 null */
  me: unknown;
  /** `challenge_progress` 결과(현재 참여자) */
  progress: unknown;
  profiles: unknown;
  /** 참여자의 그룹 멤버 행(`user_id`, `left_at`). 나간 사람 표시용(GRP-R16) */
  members: unknown;
  /** 오늘(day_key) 이 챌린지에 올라온 기록의 작성자들 */
  todayRecords: unknown;
  myRecords: unknown;
  today: string;
  userId: string;
};

export type ParticipantView = {
  userId: string;
  isMe: boolean;
  nickname: string;
  avatarPath: string | null;
  /** "달성 40%", "남은 예산 ₩12,000" 같은 진행률 문구 */
  progress: string;
  /** 쌓인 양 막대의 채움(0~1). 진행률 문구와 같은 행 값으로 계산한다 */
  fill: number;
  /** 연속 기록 일수 */
  streak: number;
  /** 기록한 날 수(day_key 기준) */
  days: number;
  /** 예산형 사용액(다른 타입은 null) */
  spent: number | null;
  /** 오늘 올라온 기록 수 */
  todayCount: number;
};

export type ChallengeDetail = {
  id: string;
  groupId: string;
  type: ChallengeType;
  /** 기본 제목(그룹·타인 화면용) */
  title: string;
  /** 내 화면 제목(내 제목이 있으면 그것) */
  myTitle: string;
  icon: string | null;
  startDate: string;
  endDate: string;
  goalValue: number | null;
  budgetAmount: number | null;
  /** 집계 항목의 단위 */
  unit: string | null;
  recordLimit: RecordLimit;
  rankingEnabled: boolean;
  joined: boolean;
  customTitle: string | null;
  participants: ParticipantView[];
  myRecords: MyRecordTime[];
  /** 읽은 시점의 day_key */
  today: string;
};

export function progressText(
  type: ChallengeType,
  row: ProgressRow,
  goal: { goalValue: number | null; unit: string | null },
): string {
  return formatProgress(type, { ...row, goal_value: goal.goalValue, unit: goal.unit });
}

function participantFill(
  type: ChallengeType,
  p: { rate: number | null; spent: number | null; total: number | null },
  c: { goal_value: number | null; budget_amount: number | null },
): number {
  switch (type) {
    case 'proof':
      return fillRatio(p.rate ?? 0, 1);
    case 'budget':
      return fillRatio(p.spent ?? 0, c.budget_amount ?? 0);
    case 'accumulate':
      return fillRatio(p.total ?? 0, c.goal_value ?? 0);
  }
}

export function parseChallengeDetail(raw: RawDetail): ChallengeDetail {
  const c = challengeSchema.parse(raw.challenge);
  const fields = z.array(fieldSchema).parse(raw.fields);
  const me = raw.me === null ? null : meSchema.parse(raw.me);
  const progress = z.array(progressSchema).parse(raw.progress);
  const profiles = new Map(
    z
      .array(profileSchema)
      .parse(raw.profiles)
      .map((p) => [p.id, p]),
  );
  const leftAt = new Map(
    z
      .array(memberSchema)
      .parse(raw.members)
      .map((m) => [m.user_id, m.left_at]),
  );
  const todayCounts = new Map<string, number>();
  for (const r of z.array(todayRecordSchema).parse(raw.todayRecords)) {
    todayCounts.set(r.user_id, (todayCounts.get(r.user_id) ?? 0) + 1);
  }
  const unit = fields.find((f) => f.id === c.metric_field_id)?.unit ?? null;

  const views = progress.map((p): ParticipantView => {
    const profile = profiles.get(p.user_id);
    return {
      userId: p.user_id,
      isMe: p.user_id === raw.userId,
      // 그룹을 나갔거나 내보내진 참여자는 "(나감)"을 붙인다(GRP-R16)
      nickname: memberDisplayName({
        nickname: profile?.nickname ?? challengeStrings.detail.unknownName,
        left_at: leftAt.get(p.user_id) ?? null,
      }),
      avatarPath: profile?.avatar_url ?? null,
      progress: progressText(c.type, p, { goalValue: c.goal_value, unit }),
      fill: participantFill(c.type, p, c),
      streak: p.streak,
      days: p.days,
      spent: p.spent,
      todayCount: todayCounts.get(p.user_id) ?? 0,
    };
  });

  return {
    id: c.id,
    groupId: c.group_id,
    type: c.type,
    title: c.title,
    myTitle: displayTitle(c, me),
    icon: c.icon,
    startDate: c.start_date,
    endDate: c.end_date,
    goalValue: c.goal_value,
    budgetAmount: c.budget_amount,
    unit,
    recordLimit: c.record_limit,
    rankingEnabled: c.ranking_enabled,
    joined: me !== null,
    customTitle: me?.custom_title ?? null,
    // 내가 맨 앞, 나머지는 참여한 순서 그대로
    participants: [...views.filter((v) => v.isMe), ...views.filter((v) => !v.isMe)],
    myRecords: z.array(myRecordSchema).parse(raw.myRecords),
    today: raw.today,
  };
}

export type ChallengePhase = 'upcoming' | 'ongoing' | 'ended';

/** 종료는 현재 day_key > end_date(CHL-R17) */
export function phaseOf(startDate: string, endDate: string, today: string): ChallengePhase {
  if (today > endDate) return 'ended';
  if (today < startDate) return 'upcoming';
  return 'ongoing';
}

export type RecordAction = {
  enabled: boolean;
  /** 못 누르는 이유. 누를 수 있으면 null */
  reason: 'upcoming' | 'limit' | null;
  /** reason이 limit일 때 다시 기록할 수 있는 시각 */
  until: Date | null;
  startDate: string;
};

export type DetailActions = {
  phase: ChallengePhase;
  canJoin: boolean;
  canLeave: boolean;
  /** 참여 중일 때만 있다 */
  record: RecordAction | null;
};

/**
 * 상세 화면 버튼 상태. 기록 버튼은 끝난 챌린지에서 숨기고(null), 그 밖에는 서버 기록에 대기열(올리는 중) 기록을 더해서 판정한다(REC-R7).
 * 화면 안내용이고 최종 판정은 DB가 한다.
 */
export function detailActions(d: ChallengeDetail, queued: readonly QueuedRecord[], now: Date): DetailActions {
  const phase = phaseOf(d.startDate, d.endDate, dayKeyOf(now));
  const base = { phase, canJoin: !d.joined && phase !== 'ended', canLeave: d.joined && phase !== 'ended' };
  if (!d.joined) return { ...base, record: null };
  // 끝난 챌린지에서는 기록 버튼을 숨긴다(설계 04, CHL-R17). 머리말의 "끝난 챌린지예요"가 안내한다.
  if (phase === 'ended') return { ...base, record: null };
  if (phase === 'upcoming') {
    return { ...base, record: { enabled: false, reason: 'upcoming', until: null, startDate: d.startDate } };
  }
  const until = nextRecordAt(d.recordLimit, withQueuedRecords(d.myRecords, queued, d.id), now);
  return {
    ...base,
    record: { enabled: until === null, reason: until === null ? null : 'limit', until, startDate: d.startDate },
  };
}

/** 상세 화면 머리말의 목표 문구: "목표 20일", "예산 ₩50,000", "목표 100 km" */
export function goalSummary(d: Pick<ChallengeDetail, 'type' | 'goalValue' | 'budgetAmount' | 'unit'>): string {
  const s = challengeStrings.detail;
  if (d.type === 'budget') return s.goalBudget(`₩${formatNumber(d.budgetAmount ?? 0)}`);
  const goal = d.goalValue ?? 0;
  if (d.type === 'proof') return s.goalProof(goal);
  return s.goalAccumulate(d.unit ? `${formatNumber(goal)} ${d.unit}` : formatNumber(goal));
}

const CUSTOM_TITLE_MAX = 20;

/**
 * 내 제목 입력을 저장할 값으로 바꾼다(CHL-R13). 앞뒤 공백을 빼고 1~20자(코드 포인트)면 그 값,
 * 비었으면 null(내 제목 지우기), 20자를 넘으면 받지 않는다. 최종 검사는 DB(`set_custom_title`)가 한다.
 */
export function normalizeCustomTitle(input: string): { ok: true; title: string | null } | { ok: false } {
  const title = input.trim();
  if (title === '') return { ok: true, title: null };
  return [...title].length <= CUSTOM_TITLE_MAX ? { ok: true, title } : { ok: false };
}

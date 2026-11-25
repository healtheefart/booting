import { addDays } from '@/src/lib/day-key';

import { CREATE_MESSAGES, LIMITS, createChallengeSchema } from '../create-schema';
import type { ChallengeType, FieldKind } from '../types';

// 챌린지 만들기 마법사의 입력 상태와 순수 로직(CHL-R1~R5, R14, R15, R18).
// 화면은 이 모듈을 부르기만 한다. 앱 검증은 편의용이고 같은 규칙을 DB(create_challenge)가 다시 검사한다.

export type FieldDraft = {
  key: string;
  label: string;
  kind: FieldKind;
  unit: string;
  options: string[];
  required: boolean;
};

export type LimitMode = 'none' | 'per_day' | 'interval';

export type Draft = {
  type: ChallengeType | null;
  title: string;
  icon: string | null;
  /** 0이면 오늘, 1이면 내일 시작 */
  startOffset: 0 | 1;
  /** 기간 일수(시작일 포함) */
  days: number;
  /** 목표 횟수·예산·목표치(입력 그대로) */
  goal: string;
  fields: FieldDraft[];
  metricKey: string | null;
  limitMode: LimitMode;
  limitValue: string;
  ranking: boolean;
};

export const WIZARD_STEPS = 5;

export const emptyDraft = (): Draft => ({
  type: null,
  title: '',
  icon: null,
  startOffset: 0,
  days: 30,
  goal: '',
  fields: [],
  metricKey: null,
  limitMode: 'none',
  limitValue: '',
  ranking: false,
});

const needsMetric = (t: ChallengeType | null): boolean => t === 'budget' || t === 'accumulate';

export const eligibleMetricFields = (d: Draft): FieldDraft[] =>
  d.fields.filter((f) => f.kind === 'number' && f.required);

/** 집계 항목 지정을 맞춘다: 쓸 수 없게 된 지정은 풀고, 후보가 하나뿐이면 자동으로 고른다(CHL-R4). */
function normalize(d: Draft): Draft {
  if (!needsMetric(d.type)) return d.metricKey === null ? d : { ...d, metricKey: null };
  const eligible = eligibleMetricFields(d);
  let metricKey = d.metricKey;
  if (metricKey !== null && !eligible.some((f) => f.key === metricKey)) metricKey = null;
  if (metricKey === null && eligible.length === 1) metricKey = (eligible[0] as FieldDraft).key;
  return metricKey === d.metricKey ? d : { ...d, metricKey };
}

export const setType = (d: Draft, type: ChallengeType): Draft => normalize({ ...d, type });

export const setMetric = (d: Draft, key: string | null): Draft => normalize({ ...d, metricKey: key });

function nextKey(fields: FieldDraft[]): string {
  const used = new Set(fields.map((f) => f.key));
  let n = 1;
  while (used.has(`f${n}`)) n += 1;
  return `f${n}`;
}

/** 항목을 맨 뒤에 더한다. 5개를 넘으면 그대로 둔다(CHL-R18). */
export function addField(d: Draft, kind: FieldKind): Draft {
  if (d.fields.length >= LIMITS.fields) return d;
  const field: FieldDraft = { key: nextKey(d.fields), label: '', kind, unit: '', options: [], required: false };
  return normalize({ ...d, fields: [...d.fields, field] });
}

export function updateField(d: Draft, index: number, patch: Partial<Omit<FieldDraft, 'key'>>): Draft {
  const current = d.fields[index];
  if (current === undefined) return d;
  const next: FieldDraft = { ...current, ...patch };
  if (next.kind !== 'select') next.options = [];
  return normalize({ ...d, fields: d.fields.map((f, i) => (i === index ? next : f)) });
}

export function removeField(d: Draft, index: number): Draft {
  if (d.fields[index] === undefined) return d;
  return normalize({ ...d, fields: d.fields.filter((_, i) => i !== index) });
}

/** 위(-1)/아래(1) 버튼으로 순서를 바꾼다(CHL-R3). 끝에서는 그대로 둔다. */
export function moveField(d: Draft, index: number, dir: -1 | 1): Draft {
  const target = index + dir;
  const a = d.fields[index];
  const b = d.fields[target];
  if (a === undefined || b === undefined) return d;
  const fields = [...d.fields];
  fields[index] = b;
  fields[target] = a;
  return { ...d, fields };
}

export type ChallengePayload = {
  group_id: string;
  type: ChallengeType | null;
  title: string;
  icon: string | null;
  start_date: string;
  end_date: string;
  goal_value: number | null;
  budget_amount: number | null;
  ranking_enabled: boolean;
  record_limit: { mode: 'none' } | { mode: 'per_day' | 'interval'; value: number };
  fields: {
    key: string;
    label: string;
    kind: FieldKind;
    unit: string | null;
    options: string[] | null;
    required: boolean;
  }[];
  metric_field_key: string | null;
};

const toNumberOrNull = (s: string): number | null => {
  const t = s.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** RPC `create_challenge(p)`에 보낼 값. `today`는 지금의 day_key. */
export function toPayload(d: Draft, groupId: string, today: string): ChallengePayload {
  const start = addDays(today, d.startOffset);
  const goal = toNumberOrNull(d.goal);
  const limitValue = Number(d.limitValue.trim());
  return {
    group_id: groupId,
    type: d.type,
    title: d.title,
    icon: d.icon,
    start_date: start,
    end_date: addDays(start, d.days - 1),
    goal_value: d.type === 'budget' ? null : goal,
    budget_amount: d.type === 'budget' ? goal : null,
    ranking_enabled: d.ranking,
    record_limit: d.limitMode === 'none' ? { mode: 'none' } : { mode: d.limitMode, value: limitValue },
    fields: d.fields.map((f) => ({
      key: f.key,
      label: f.label,
      kind: f.kind,
      unit: f.kind === 'number' && f.unit.trim() !== '' ? f.unit.trim() : null,
      options: f.kind === 'select' ? f.options.map((o) => o.trim()).filter((o) => o !== '') : null,
      required: f.required,
    })),
    metric_field_key: needsMetric(d.type) ? d.metricKey : null,
  };
}

export const WIZARD_MESSAGES = {
  type: '챌린지 종류를 골라 주세요',
  days: '기간은 1일 이상으로 정해 주세요',
  metricNone: '꼭 입력해야 하는 숫자 항목이 하나 필요해요. 숫자 항목을 추가하고 "꼭 입력"으로 바꿔 주세요',
  metricPick: '합산할 숫자 항목을 하나 고르세요',
  perDay: '하루 횟수는 1~30 사이 정수로 정해 주세요',
  interval: '간격은 1~24시간 사이 정수로 정해 주세요',
} as const;

const isIntIn = (s: string, min: number, max: number): boolean => {
  const n = toNumberOrNull(s);
  return n !== null && Number.isInteger(n) && n >= min && n <= max;
};

type Step = 1 | 2 | 3 | 4 | 5;

/**
 * 스키마 오류 위치가 속한 단계. 설계: ① 종류 ② 제목·기간·목표 ③ 입력 항목 ④ 기록 제한 ⑤ 확인.
 * 종류와 기록 제한은 `checkStep`이 먼저 걸러서 스키마 오류가 여기까지 오지 않는다. 그 밖의 오류는 확인 단계가 맡는다.
 */
function stepOfPath(path: readonly PropertyKey[]): Step {
  switch (path[0]) {
    case 'title':
    case 'icon':
    case 'start_date':
    case 'end_date':
    case 'goal_value':
    case 'budget_amount':
    case 'ranking_enabled':
      return 2;
    case 'fields':
    case 'metric_field_key':
      return 3;
    default:
      return 5;
  }
}

function checkStep(d: Draft, step: 1 | 2 | 3 | 4, groupId: string, today: string): string | null {
  if (step === 1 && d.type === null) return WIZARD_MESSAGES.type;
  if (step === 2 && (!Number.isInteger(d.days) || d.days < 1)) return WIZARD_MESSAGES.days;
  if (step === 3 && needsMetric(d.type)) {
    if (eligibleMetricFields(d).length === 0) return WIZARD_MESSAGES.metricNone;
    if (d.metricKey === null) return WIZARD_MESSAGES.metricPick;
  }
  if (step === 4 && d.limitMode === 'per_day' && !isIntIn(d.limitValue, 1, LIMITS.perDayMax)) {
    return WIZARD_MESSAGES.perDay;
  }
  if (step === 4 && d.limitMode === 'interval' && !isIntIn(d.limitValue, 1, LIMITS.intervalMaxHours)) {
    return WIZARD_MESSAGES.interval;
  }
  if (step === 1 || d.type === null) return null;
  const parsed = createChallengeSchema.safeParse(toPayload(d, groupId, today));
  if (parsed.success) return null;
  return parsed.error.issues.find((i) => stepOfPath(i.path) === step)?.message ?? null;
}

/**
 * 그 단계에서 막아야 할 오류 문구, 없으면 null. 5단계(확인)는 앞 단계 오류를 모두 다시 검사한다.
 * 앞 단계 오류가 있어도 지금 단계 것만 알린다.
 */
export function validateStep(d: Draft, step: Step, groupId: string, today: string): string | null {
  if (step < 5) return checkStep(d, step as 1 | 2 | 3 | 4, groupId, today);
  for (const s of [1, 2, 3, 4] as const) {
    const message = checkStep(d, s, groupId, today);
    if (message !== null) return message;
  }
  const parsed = createChallengeSchema.safeParse(toPayload(d, groupId, today));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? CREATE_MESSAGES.title);
}

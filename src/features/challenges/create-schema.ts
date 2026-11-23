import { z } from 'zod';

import { isAllowedEmoji } from './emoji';

// 챌린지 만들기 검증(CHL-R1~R5, R14, R15, R18). 모양은 RPC `create_challenge(p jsonb)`의 payload와 같다.
// 같은 규칙을 DB 제약과 RPC가 다시 검사한다. 이 스키마는 사용자에게 빨리 알려 주기 위한 것이다.

export const CREATE_MESSAGES = {
  title: '제목을 입력해 주세요',
  titleLength: '제목은 1~20자로 정해 주세요',
  dateOrder: '종료일은 시작일과 같거나 뒤여야 해요',
  proofGoal: '목표 횟수를 1 이상 정수로 정해 주세요',
  budgetAmount: '예산은 0보다 크게 정해 주세요',
  accumulateGoal: '목표치는 0보다 크게 정해 주세요',
  metric: '집계할 숫자 항목을 골라 주세요',
  fieldsMax: '입력 항목은 5개까지 만들 수 있어요',
  label: '항목 이름은 1~20자로 정해 주세요',
  options: '선택지는 1~10개로 정해 주세요',
  optionDuplicate: '같은 선택지가 두 번 있어요',
  fieldDuplicate: '같은 항목이 두 번 있어요',
  icon: '이모지 하나를 골라 주세요',
} as const;

export const LIMITS = {
  titleMax: 20,
  fields: 5,
  labelMax: 20,
  optionsMax: 10,
  perDayMax: 30,
  intervalMaxHours: 24,
} as const;

const charLength = (s: string): number => [...s].length;

const fieldSchema = z
  .object({
    key: z.string().trim().min(1),
    label: z
      .string()
      .trim()
      .refine((s) => charLength(s) >= 1 && charLength(s) <= LIMITS.labelMax, CREATE_MESSAGES.label),
    kind: z.enum(['number', 'text', 'select', 'boolean']),
    unit: z.string().trim().nullish(),
    options: z.array(z.string().trim().min(1, CREATE_MESSAGES.options)).nullish(),
    required: z.boolean(),
  })
  .superRefine((f, ctx) => {
    if (f.kind !== 'select') return;
    const options = f.options ?? [];
    if (options.length < 1 || options.length > LIMITS.optionsMax) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: CREATE_MESSAGES.options });
    } else if (new Set(options).size !== options.length) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: CREATE_MESSAGES.optionDuplicate });
    }
  });

export const recordLimitSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('none'), value: z.null().optional() }),
  z.object({ mode: z.literal('per_day'), value: z.number().int().min(1).max(LIMITS.perDayMax) }),
  z.object({ mode: z.literal('interval'), value: z.number().int().min(1).max(LIMITS.intervalMaxHours) }),
]);

export const createChallengeSchema = z
  .object({
    group_id: z.uuid(),
    type: z.enum(['proof', 'budget', 'accumulate']),
    title: z
      .string()
      .trim()
      .min(1, CREATE_MESSAGES.title)
      .refine((s) => charLength(s) <= LIMITS.titleMax, CREATE_MESSAGES.titleLength),
    icon: z.string().refine(isAllowedEmoji, CREATE_MESSAGES.icon).nullish(),
    start_date: z.iso.date(),
    end_date: z.iso.date(),
    goal_value: z.number().nullish(),
    budget_amount: z.number().nullish(),
    ranking_enabled: z.boolean().optional(),
    record_limit: recordLimitSchema,
    fields: z.array(fieldSchema).max(LIMITS.fields, CREATE_MESSAGES.fieldsMax),
    metric_field_key: z.string().nullish(),
  })
  .superRefine((c, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });

    // ISO 날짜(YYYY-MM-DD)는 문자열 비교가 날짜 비교와 같다.
    if (c.end_date < c.start_date) issue('end_date', CREATE_MESSAGES.dateOrder);

    const goal = c.goal_value ?? null;
    const budget = c.budget_amount ?? null;
    if (c.type === 'proof' && (goal === null || !Number.isInteger(goal) || goal < 1)) {
      issue('goal_value', CREATE_MESSAGES.proofGoal);
    }
    if (c.type === 'budget' && (budget === null || !(budget > 0))) issue('budget_amount', CREATE_MESSAGES.budgetAmount);
    if (c.type === 'accumulate' && (goal === null || !(goal > 0))) issue('goal_value', CREATE_MESSAGES.accumulateGoal);

    const keys = c.fields.map((f) => f.key);
    if (new Set(keys).size !== keys.length) issue('fields', CREATE_MESSAGES.fieldDuplicate);

    // 예산형·누적형은 숫자 형식의 필수 항목 하나를 집계 대상으로 지정해야 한다(CHL-R4).
    const needsMetric = c.type === 'budget' || c.type === 'accumulate';
    const metricKey = c.metric_field_key ?? null;
    if (needsMetric || metricKey !== null) {
      const metric = c.fields.find((f) => f.key === metricKey);
      if (!metric || metric.kind !== 'number' || !metric.required) issue('metric_field_key', CREATE_MESSAGES.metric);
    }
  });

export type CreateChallengeInput = z.infer<typeof createChallengeSchema>;

import { z } from 'zod';

import type { ChallengeCardRow } from './types';

// RPC `my_challenge_cards()` 응답을 좁힌다(생성 타입이 아직 없다). numeric 열은 JSON 숫자로 온다.

const recordLimitSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('none'), value: z.null().optional() }),
  z.object({ mode: z.literal('per_day'), value: z.number() }),
  z.object({ mode: z.literal('interval'), value: z.number() }),
]);

const nullableNumber = z.number().nullable();

const cardSchema = z.object({
  challenge_id: z.string(),
  group_id: z.string(),
  group_name: z.string().nullable(), // 1대1 방은 null(GRP-R24)
  type: z.enum(['proof', 'budget', 'accumulate']),
  title: z.string(),
  custom_title: z.string().nullable(),
  icon: z.string().nullable(),
  start_date: z.string(),
  end_date: z.string(),
  goal_value: nullableNumber,
  budget_amount: nullableNumber,
  record_limit: recordLimitSchema,
  days: z.number(),
  streak: z.number(),
  rate: nullableNumber,
  spent: nullableNumber,
  remaining: nullableNumber,
  total: nullableNumber,
  today_count: z.number(),
  today_amount: nullableNumber,
  today_records: z.array(z.object({ id: z.string().optional(), captured_at: z.string(), day_key: z.string() })),
  unit: z.string().nullable(),
});

export function parseCardRows(data: unknown): ChallengeCardRow[] {
  if (data === null || data === undefined) return [];
  return z.array(cardSchema).parse(data);
}

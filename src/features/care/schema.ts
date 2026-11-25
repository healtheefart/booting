import { z } from 'zod';

import { CARE_LIMITS, CARE_MESSAGES as M } from './strings';

// 챙겨주기 만들기·수정 폼 검증(CARE-R10~R12). 같은 규칙을 DB 제약이 다시 검사한다(core-beliefs 7).
// 이 스키마는 사용자에게 빨리 알려 주기 위한 것이다.

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const charLength = (s: string): number => [...s].length;

export const careReminderSchema = z.object({
  receiverId: z.string().uuid(M.receiver),
  days: z
    .array(z.number().int().min(1, M.days).max(7, M.days))
    .min(1, M.days)
    .refine((a) => new Set(a).size === a.length, M.daysDuplicate),
  times: z
    .array(z.string().regex(TIME_RE, M.timeFormat))
    .min(1, M.times)
    .max(CARE_LIMITS.timesMax, M.timesMax)
    .refine((a) => new Set(a).size === a.length, M.timesDuplicate),
  repeatIntervalMin: z.number(M.interval).int(M.interval).min(1, M.interval).max(CARE_LIMITS.intervalMax, M.interval),
  maxRepeats: z.number(M.repeats).int(M.repeats).min(1, M.repeats).max(CARE_LIMITS.repeatsMax, M.repeats),
  message: z
    .string()
    .trim()
    .refine((s) => charLength(s) >= 1 && charLength(s) <= CARE_LIMITS.messageMax, M.message),
  enabled: z.boolean(),
});

export type CareReminderInput = z.infer<typeof careReminderSchema>;

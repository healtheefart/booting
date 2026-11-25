import { z } from 'zod';

import { isAllowedEmoji } from '@/src/features/challenges';

import { CARE_LIMITS, CARE_MESSAGES as M } from './strings';

// 챙겨주기 보내기 폼 검증(CARE-R11, R12, R15). 같은 규칙을 DB 제약이 다시 검사한다(core-beliefs 7).
// 이 스키마는 사용자에게 빨리 알려 주기 위한 것이다.

// 코드포인트 기준 길이(DB char_length와 같다).
const charLength = (s: string): number => [...s].length;

export const sendCareSchema = z.object({
  receiverId: z.string().uuid(M.receiver),
  message: z
    .string()
    .trim()
    .refine((s) => charLength(s) >= 1 && charLength(s) <= CARE_LIMITS.messageMax, M.message),
  // 챌린지 아이콘과 같은 허용 목록(ADR-0014). 목록 항목은 모두 이모지 1개라 "1개만"도 함께 확인된다.
  emoji: z
    .string()
    .nullable()
    .refine((e) => e === null || isAllowedEmoji(e), M.emoji),
  repeatIntervalMin: z.number(M.interval).int(M.interval).min(1, M.interval).max(CARE_LIMITS.intervalMax, M.interval),
  maxRepeats: z.number(M.repeats).int(M.repeats).min(1, M.repeats).max(CARE_LIMITS.repeatsMax, M.repeats),
});

export type SendCareInput = z.infer<typeof sendCareSchema>;

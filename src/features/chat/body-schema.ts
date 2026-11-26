import { z } from 'zod';

import { CHAT_LIMITS, chatStrings } from './strings';

// 메시지 본문 검증(CHAT-R1). 같은 규칙을 DB check가 다시 검사한다(core-beliefs 7).
// 빈 값은 보내기 버튼이 꺼져 있어 문구를 보여 주지 않는다.

// 코드포인트 기준 길이(DB char_length와 같다).
const charLength = (s: string): number => Array.from(s).length;

export const messageBodySchema: z.ZodType<string> = z
  .string()
  .trim()
  .refine((s) => charLength(s) >= 1)
  .refine((s) => charLength(s) <= CHAT_LIMITS.bodyMax, chatStrings.bodyTooLong);

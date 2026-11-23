import { z } from 'zod';

// 닉네임 규칙(AUTH-R4): 앞뒤 공백을 지운 뒤 2~12자.
// DB check `char_length(trim(nickname)) between 2 and 12`와 같은 값이 되도록 코드 포인트로 센다.
export const NICKNAME_MESSAGE = '닉네임은 2~12자로 정해 주세요';

const charLength = (s: string): number => [...s].length;

export const nicknameSchema: z.ZodType<string> = z
  .string({ error: NICKNAME_MESSAGE })
  .trim()
  .refine((s) => charLength(s) >= 2 && charLength(s) <= 12, { message: NICKNAME_MESSAGE });

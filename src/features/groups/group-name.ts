import { z } from 'zod';

// 그룹 이름 규칙(GRP-R17): 앞뒤 공백을 지운 뒤 1~20자. DB check와 같게 코드 포인트로 센다.
export const GROUP_NAME_MESSAGE = '그룹 이름은 1~20자로 정해 주세요';

const charLength = (s: string): number => [...s].length;

export const groupNameSchema: z.ZodType<string> = z
  .string({ error: GROUP_NAME_MESSAGE })
  .trim()
  .refine((s) => charLength(s) >= 1 && charLength(s) <= 20, { message: GROUP_NAME_MESSAGE });

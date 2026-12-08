import { z } from 'zod';

// 쪽지 글 검증(NOTE-R3). 같은 규칙을 DB(send_note, notes_body_check)가 다시 검사한다(core-beliefs 7).

export const NOTE_BODY_MAX = 50;

// 코드포인트 기준 길이(DB char_length와 같다).
const charLength = (s: string): number => Array.from(s).length;

/** 앞뒤 공백을 지운 뒤 1~50자. 통과하면 지운 값을 돌려준다 */
export const noteBodySchema = z
  .string()
  .trim()
  .refine((s) => charLength(s) >= 1)
  .refine((s) => charLength(s) <= NOTE_BODY_MAX);

/** 50자를 넘었는가(안내 문구용). 빈 글은 넘은 것이 아니다 */
export const isNoteTooLong = (text: string): boolean => charLength(text.trim()) > NOTE_BODY_MAX;

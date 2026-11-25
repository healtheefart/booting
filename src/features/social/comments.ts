import { z } from 'zod';
import { COMMENT_INVALID } from './errors';

export const COMMENT_MAX = 300;

// DB의 char_length(trim(body))와 같게 코드포인트로 센다.
const count = (s: string): number => Array.from(s).length;

export const commentSchema = z
  .string()
  .trim()
  .refine((s) => count(s) >= 1 && count(s) <= COMMENT_MAX, COMMENT_INVALID);

export function remainingChars(body: string): number {
  return COMMENT_MAX - count(body.trim());
}

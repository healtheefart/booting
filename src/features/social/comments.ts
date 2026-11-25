import { z } from 'zod';
import { COMMENT_INVALID } from './errors';

export const COMMENT_MAX = 300;

// DB(add_comment)와 같게 앞뒤 공백을 뗀 뒤 코드포인트로 센다. DB는 \s·U+3000·U+00A0을 떼고,
// JS trim()은 이것들을 포함한 유니코드 공백 전체를 뗀다. 줄바꿈·탭·전각 공백·NBSP만 있는 댓글은 양쪽 모두 거부한다.
// 그 밖의 드문 공백(U+2003 등)은 앱이 더 엄격할 수 있다(앱 검증은 편의용, DB가 최종 판정).
const count = (s: string): number => Array.from(s).length;

export const commentSchema = z
  .string()
  .trim()
  .refine((s) => count(s) >= 1 && count(s) <= COMMENT_MAX, COMMENT_INVALID);

export function remainingChars(body: string): number {
  return COMMENT_MAX - count(body.trim());
}

import { z } from 'zod';
import { COMMENT_INVALID } from './errors';

export const COMMENT_MAX = 300;

export const commentSchema = z.string().trim().min(1, COMMENT_INVALID).max(COMMENT_MAX, COMMENT_INVALID);

export function remainingChars(body: string): number {
  return COMMENT_MAX - body.length;
}

import { z } from 'zod';

import type { ChallengeField } from '@/src/features/challenges';

import type { ReelClip } from './types';

// RPC `day_reel`과 `challenge_fields` 응답을 좁힌다(생성 타입이 아직 없다).

/** 영상 위 메모(REEL-R4): 문자열이 아니거나 없으면(메모 칼럼 전 옛 응답) null. */
export const memoSchema = z
  .unknown()
  .optional()
  .transform((v): string | null => (typeof v === 'string' ? v : null));

const clipSchema = z.object({
  record_id: z.string(),
  video_path: z.string().nullable(),
  thumb_path: z.string().nullable(),
  duration_ms: z.number(),
  captured_at: z.string(),
  values: z.record(z.string(), z.unknown()),
  video_expired: z.boolean(),
  memo: memoSchema,
});

const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(['number', 'text', 'select', 'boolean']),
  unit: z.string().nullable(),
  options: z.array(z.string()).nullable(),
  required: z.boolean(),
  sort_order: z.number(),
});

export function parseReelClips(data: unknown): ReelClip[] {
  if (data === null || data === undefined) return [];
  return z.array(clipSchema).parse(data);
}

export function parseFieldRows(data: unknown): ChallengeField[] {
  if (data === null || data === undefined) return [];
  return z
    .array(fieldSchema)
    .parse(data)
    .sort((a, b) => a.sort_order - b.sort_order);
}

/** 'YYYY-MM-DD' 형식이고 실제 달력에 있는 날짜인가(라우트 파라미터 검사) */
export function isDayKey(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

import { z } from 'zod';

import type { ChallengeField } from '@/src/features/challenges';

import { memoSchema } from './parsers';
import type { ReelClip } from './types';

// 내 하루 영상은 나간 그룹 것도 볼 수 있게 day_reel 대신 my_day_clips(본인 기록만)에서 그 챌린지 행을 고른다
// (MY-R4, 2026-11-25 결정). 입력 항목도 행의 fields를 쓴다(나간 그룹은 challenge_fields RLS로 못 읽을 수 있다).

const rowSchema = z.object({
  record_id: z.string(),
  challenge_id: z.string(),
  captured_at: z.string(),
  values: z.record(z.string(), z.unknown()),
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      kind: z.enum(['number', 'text', 'select', 'boolean']),
      unit: z.string().nullable(),
      sort_order: z.number(),
    }),
  ),
  video_path: z.string().nullable(),
  thumb_path: z.string().nullable(),
  duration_ms: z.number(),
  video_expired: z.boolean(),
  memo: memoSchema,
});

/** 보는 사람이 영상 주인이면 내 하루 영상이다. 로그인 정보가 없으면 아니다. */
export const isOwnReel = (viewerId: string | null, userId: string): boolean => viewerId !== null && viewerId === userId;

export function myReelFromDayClips(
  data: unknown,
  challengeId: string,
): { clips: ReelClip[]; fields: ChallengeField[] } {
  const rows = z
    .array(rowSchema)
    .parse(data ?? [])
    .filter((r) => r.challenge_id === challengeId)
    .sort((a, b) => Date.parse(a.captured_at) - Date.parse(b.captured_at));
  const clips = rows.map((r): ReelClip => ({
    record_id: r.record_id,
    video_path: r.video_path,
    thumb_path: r.thumb_path,
    duration_ms: r.duration_ms,
    captured_at: r.captured_at,
    values: r.values,
    video_expired: r.video_expired,
    memo: r.memo,
  }));
  const fields = [...(rows[0]?.fields ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((f): ChallengeField => ({ ...f, options: null, required: false }));
  return { clips, fields };
}

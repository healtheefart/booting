import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import type { ReelTitle } from './share-actions';

const rowsSchema = z.array(
  z.object({ challenge_id: z.string(), title: z.string(), custom_title: z.string().nullable() }),
);

/**
 * 저장·공유 파일 제목용: 챌린지 기본 제목과 보는 사람의 내 제목. 못 읽으면 null(대체 제목을 쓴다).
 * 챌린지를 읽을 수 없는 내 영상(나간 그룹)은 my_day_clips 행의 제목을 쓴다(MY-R4).
 * 제목 때문에 저장을 막지 않으므로 오류는 던지지 않고 null로 둔다.
 */
export async function fetchReelTitle(
  client: SupabaseClient,
  challengeId: string,
  userId: string,
  day: string,
  viewerId: string,
): Promise<ReelTitle | null> {
  const challenge = await client.from('challenges').select('title').eq('id', challengeId).maybeSingle();
  if (!challenge.error && challenge.data) {
    const mine = await client
      .from('challenge_participants')
      .select('custom_title')
      .eq('challenge_id', challengeId)
      .eq('user_id', viewerId)
      .maybeSingle();
    const custom = mine.error ? null : ((mine.data as { custom_title: string | null } | null)?.custom_title ?? null);
    return { title: (challenge.data as { title: string }).title, custom_title: custom };
  }
  if (userId !== viewerId) return null;
  const rows = await client.rpc('my_day_clips', { p_day: day });
  if (rows.error) return null;
  const parsed = rowsSchema.safeParse(rows.data ?? []);
  const row = parsed.success ? parsed.data.find((r) => r.challenge_id === challengeId) : undefined;
  return row ? { title: row.title, custom_title: row.custom_title } : null;
}

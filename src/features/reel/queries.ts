import type { SupabaseClient } from '@supabase/supabase-js';

import type { ChallengeField } from '@/src/features/challenges';
import { createSignedUrlMap } from '@/src/lib/storage-urls';

import { isOwnReel, myReelFromDayClips } from './my-day-reel';
import { parseFieldRows, parseReelClips } from './parsers';
import type { ReelClip } from './types';

// 영상 서명 URL은 1시간(3600초)이다(REEL-R13). 읽기는 RLS가 같은 그룹 멤버만 통과시킨다(REEL-R2).
const BUCKET = 'records';
const SIGNED_URL_SECONDS = 3600;

export type ReelData = {
  clips: ReelClip[];
  fields: ChallengeField[];
  /** video_path → 서명 URL. 만료된 클립(video_path null)은 없다 */
  urls: Record<string, string>;
};

/**
 * 하루 영상: 기록 목록(촬영 시각순), 오버레이용 입력 항목, 만료되지 않은 클립의 서명 URL을 한 번에 받는다. 오류는 던진다.
 * `viewerId`가 `userId`와 같으면(내 영상) day_reel 대신 my_day_clips에서 그 챌린지 행만 읽는다(나간 그룹, MY-R4).
 */
export async function fetchReel(
  client: SupabaseClient,
  challengeId: string,
  userId: string,
  day: string,
  viewerId: string | null = null,
): Promise<ReelData> {
  if (isOwnReel(viewerId, userId)) {
    const mine = await client.rpc('my_day_clips', { p_day: day });
    if (mine.error) throw new Error(mine.error.message);
    const { clips, fields } = myReelFromDayClips(mine.data, challengeId);
    return { clips, fields, urls: await signClips(client, clips) };
  }
  const [reel, fieldRows] = await Promise.all([
    client.rpc('day_reel', { p_challenge_id: challengeId, p_user_id: userId, p_day_key: day }),
    client
      .from('challenge_fields')
      .select('key, label, kind, unit, options, required, sort_order')
      .eq('challenge_id', challengeId)
      .order('sort_order'),
  ]);
  if (reel.error) throw new Error(reel.error.message);
  if (fieldRows.error) throw new Error(fieldRows.error.message);
  const clips = parseReelClips(reel.data);
  return { clips, fields: parseFieldRows(fieldRows.data), urls: await signClips(client, clips) };
}

const signClips = (client: SupabaseClient, clips: ReelClip[]) =>
  createSignedUrlMap(
    client,
    BUCKET,
    clips.filter((c) => !c.video_expired && c.video_path !== null).map((c) => c.video_path as string),
    SIGNED_URL_SECONDS,
  );

/** 한 클립의 서명 URL을 다시 받는다(재생 중 만료 대응). 못 받으면 null. */
export async function resignPath(client: SupabaseClient, path: string): Promise<string | null> {
  try {
    const map = await createSignedUrlMap(client, BUCKET, [path], SIGNED_URL_SECONDS);
    return map[path] ?? null;
  } catch {
    // 재생 중 다시 받기는 한 번만 시도하고, 못 받으면 그 클립을 건너뛴다(REEL-R13).
    return null;
  }
}

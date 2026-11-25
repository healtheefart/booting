import type { SupabaseClient } from '@supabase/supabase-js';

import { parseCardRows } from './parsers';
import type { ChallengeCardRow } from './types';

/** 내가 참여 중이고 끝나지 않은 챌린지 카드(CTAB-R2). RLS와 security invoker가 범위를 정한다. 오류는 던진다. */
export async function fetchMyCards(client: SupabaseClient): Promise<ChallengeCardRow[]> {
  const { data, error } = await client.rpc('my_challenge_cards');
  if (error) throw new Error(error.message);
  return parseCardRows(data);
}

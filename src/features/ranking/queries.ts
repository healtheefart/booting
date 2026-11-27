import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { rankingStrings } from './strings';
import type { RankingEntry, RankingRow } from './types';

// PostgREST는 numeric을 숫자로 주지만, 문자열로 와도 받는다.
const numeric = z.union([z.number(), z.string().transform(Number)]).refine((n) => Number.isFinite(n));

const rowSchema = z.object({
  user_id: z.string(),
  rank: z.number(),
  days: z.number(),
  streak: z.number(),
  rate: numeric.nullable(),
  total: numeric.nullable(),
  spent: numeric.nullable(),
  remaining: numeric.nullable(),
  remaining_ratio: numeric.nullable(),
  over_budget: z.boolean().nullable(),
});
const profileSchema = z.object({ id: z.string(), nickname: z.string().nullable(), avatar_url: z.string().nullable() });

export function parseRankingRows(raw: unknown): RankingRow[] {
  return z
    .array(rowSchema)
    .parse(raw)
    .map((r) => ({
      userId: r.user_id,
      rank: r.rank,
      days: r.days,
      streak: r.streak,
      rate: r.rate,
      total: r.total,
      spent: r.spent,
      remaining: r.remaining,
      remainingRatio: r.remaining_ratio,
      overBudget: r.over_budget === true,
    }));
}

/**
 * 챌린지 랭킹과 프로필. 랭킹이 꺼졌거나 그룹 멤버가 아니면 서버가 0행을 돌려주므로 빈 배열이다(RANK-R5).
 * 오류는 던진다.
 */
export async function fetchRanking(client: SupabaseClient, challengeId: string): Promise<RankingEntry[]> {
  const { data, error } = await client.rpc('challenge_ranking', { p_challenge_id: challengeId });
  if (error) throw new Error(error.message);
  const rows = parseRankingRows(data);
  if (rows.length === 0) return [];
  const res = await client
    .from('public_profiles')
    .select('id, nickname, avatar_url')
    .in(
      'id',
      rows.map((r) => r.userId),
    );
  if (res.error) throw new Error(res.error.message);
  const profiles = new Map(
    z
      .array(profileSchema)
      .parse(res.data)
      .map((p) => [p.id, p]),
  );
  return rows.map((r) => ({
    ...r,
    nickname: profiles.get(r.userId)?.nickname ?? rankingStrings.unknownName,
    avatarPath: profiles.get(r.userId)?.avatar_url ?? null,
  }));
}

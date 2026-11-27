import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { fetchRanking } from './queries';
import { rankingKey } from './queryKeys';

/** 순위 목록. 기록·설정이 바뀌면 `rankingKey`로 무효화되어 다음 조회 때 다시 읽는다(RANK-R6, R11). */
export const useRanking = (challengeId: string) =>
  useQuery({ queryKey: rankingKey(challengeId), queryFn: () => fetchRanking(getSupabase(), challengeId) });

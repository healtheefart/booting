import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { fetchNudgeTargets, sendNudge } from './nudge-queries';
import { socialKeys } from './queryKeys';

// 찌르기 연결부(SOC-R3, R10). 읽기·쓰기는 nudge-queries.ts, 키는 queryKeys.ts.

/** 챌린지 참여자별 찌르기 상태. 참여자일 때만 읽는다. */
export const useNudgeTargets = (challengeId: string, enabled: boolean) =>
  useQuery({
    queryKey: socialKeys.nudgeTargets(challengeId),
    queryFn: () => fetchNudgeTargets(getSupabase(), challengeId),
    enabled,
  });

/** 찌르기. 성공·실패 뒤 대상 상태(1시간 제한, 오늘 기록)를 다시 읽는다. */
export function useSendNudge(challengeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (toUserId: string) => sendNudge(getSupabase(), challengeId, toUserId),
    onSettled: () => qc.invalidateQueries({ queryKey: socialKeys.nudgeTargets(challengeId) }),
  });
}

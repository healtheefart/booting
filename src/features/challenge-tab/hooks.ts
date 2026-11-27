import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import type { QueuedRecord } from '@/src/features/challenges';
import { getSupabase } from '@/src/lib/supabase';

import { canRecordChallenge } from './card-state';
import { fetchMyCards } from './queries';
import { challengeTabKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기는 queries.ts, 키는 queryKeys.ts.
export const useChallengeCards = (userId: string | null) =>
  useQuery({
    queryKey: challengeTabKeys.cards(userId ?? ''),
    queryFn: () => fetchMyCards(getSupabase()),
    enabled: userId !== null,
  });

/** 앱이 앞으로 올 때(AppState active) 다시 읽는다. 새벽 4시가 지나 오늘이 바뀐 것도 이때 반영된다. 폴링은 하지 않는다. */
export function useRefreshOnActive(refetch: () => unknown): void {
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => sub.remove();
  }, [refetch]);
}

/**
 * 찌르기 [기록하기] 알림 응답에서 지금 그 챌린지를 기록할 수 있는지 묻는 함수(SOC-R3, ADR-0024).
 * 내 카드를 서버에서 새로 읽어(캐시도 갱신) 카드 버튼과 같은 규칙으로 판정한다. 대기열 기록도 제한에 넣는다.
 */
export function useCanRecordNow(
  userId: string | null,
  queued: readonly QueuedRecord[],
): (challengeId: string) => Promise<boolean> {
  const qc = useQueryClient();
  const queuedRef = useRef(queued);
  useEffect(() => {
    queuedRef.current = queued;
  }, [queued]);
  return useCallback(
    async (challengeId: string) => {
      if (userId === null) return false;
      const rows = await qc.fetchQuery({
        queryKey: challengeTabKeys.cards(userId),
        queryFn: () => fetchMyCards(getSupabase()),
        staleTime: 0,
      });
      return canRecordChallenge(rows, challengeId, new Date(), queuedRef.current);
    },
    [qc, userId],
  );
}

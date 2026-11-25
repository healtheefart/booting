import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getSupabase } from '@/src/lib/supabase';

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

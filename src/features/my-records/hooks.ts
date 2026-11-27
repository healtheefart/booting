import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { useOnRecordsUploaded } from '@/src/features/records';
import { isDayKey } from '@/src/features/reel';
import { getSupabase } from '@/src/lib/supabase';

import { addMonths } from './calendar';
import { fetchDayClips, fetchMonth, fetchRecordsPage, type RecordsCursor } from './queries';
import { myRecordsKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기는 queries.ts, 키는 queryKeys.ts. 기록이 올라가면 `myRecordsKeys.all`을 무효화한다(MY-R7).
const MONTH_STALE_MS = 60_000;

const monthQuery = (month: string) => ({
  queryKey: myRecordsKeys.month(month),
  queryFn: () => fetchMonth(getSupabase(), month),
  staleTime: MONTH_STALE_MS,
});

export const useMonthRecords = (month: string) => useQuery(monthQuery(month));

/** 앞뒤 달을 미리 불러와 달을 넘길 때 바로 보이게 한다(MY-R3). 폴링은 아니고 달이 바뀔 때 한 번이다. */
export function usePrefetchAdjacentMonths(month: string): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    void queryClient.prefetchQuery(monthQuery(addMonths(month, -1)));
    void queryClient.prefetchQuery(monthQuery(addMonths(month, 1)));
  }, [queryClient, month]);
}

/** 내 기록 목록: 최신순, 커서로 이어 읽는다(MY-R2). 목록 보기일 때만 읽는다(`enabled`). */
export const useRecordsList = (enabled = true) =>
  useInfiniteQuery({
    enabled,
    queryKey: myRecordsKeys.page,
    queryFn: ({ pageParam }) => fetchRecordsPage(getSupabase(), pageParam),
    initialPageParam: null as RecordsCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

/** 그날 내 기록(MY-R4) */
export const useDayClips = (day: string) =>
  useQuery({
    queryKey: myRecordsKeys.day(day),
    queryFn: () => fetchDayClips(getSupabase(), day),
    enabled: isDayKey(day),
  });

/** 앱 루트에 한 번 둔다. 기록이 서버에 올라가면 내 기록을 다시 읽는다(MY-R7). */
export function useInvalidateOnUploaded(): void {
  const queryClient = useQueryClient();
  const onUploaded = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: myRecordsKeys.all });
  }, [queryClient]);
  useOnRecordsUploaded(onUploaded);
}

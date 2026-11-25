import { useQuery } from '@tanstack/react-query';
import { getSupabase } from '@/src/lib/supabase';
import { recordKeys } from './queryKeys';
import { fetchRecordContext } from './record-context';

// 훅은 연결만 한다. 읽기 로직은 record-context.ts.
// 촬영을 시작할 때마다 새로 읽는다(staleTime 0, refetchOnMount 'always'): 기록 제한 안내가 낡은 캐시로 틀리지 않게 한다.
// 오프라인이면 다시 읽기가 멈추므로, 마지막으로 읽은 문맥을 하루 남겨 그것으로 찍게 한다(REC-R14, core-beliefs 11).
// 최종 판정은 DB가 한다(기록 제한 트리거).
const KEEP_OFFLINE_MS = 24 * 60 * 60 * 1000;

export const useRecordContext = (challengeId: string, userId: string | null) =>
  useQuery({
    queryKey: recordKeys.context(challengeId, userId ?? ''),
    queryFn: () => fetchRecordContext(getSupabase(), challengeId, userId ?? ''),
    enabled: userId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    gcTime: KEEP_OFFLINE_MS,
  });

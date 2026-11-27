import { useQuery } from '@tanstack/react-query';
import { CONTEXT_CACHE_MAX_AGE_MS, loadAndStoreRecordContext } from './context-cache';
import { recordContextLoader } from './context-cache-instance';
import { recordKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기 로직은 record-context.ts, 기기 저장은 context-cache.ts.
// 촬영을 시작할 때마다 새로 읽는다(staleTime 0, refetchOnMount 'always'): 기록 제한 안내가 낡은 캐시로 틀리지 않게 한다.
// 오프라인이면 다시 읽기가 멈추므로, 마지막으로 읽은 문맥을 하루 남겨 그것으로 찍게 한다(REC-R14, core-beliefs 11).
// 읽은 문맥은 기기에도 저장해 앱을 다시 켠 뒤에도 쓴다(REC-R6, #75). 최종 판정은 DB가 한다(기록 제한 트리거).
const KEEP_OFFLINE_MS = CONTEXT_CACHE_MAX_AGE_MS;

export const useRecordContext = (challengeId: string, userId: string | null) =>
  useQuery({
    queryKey: recordKeys.context(challengeId, userId ?? ''),
    queryFn: () => loadAndStoreRecordContext(recordContextLoader, challengeId, userId ?? ''),
    enabled: userId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    gcTime: KEEP_OFFLINE_MS,
  });

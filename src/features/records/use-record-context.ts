import { useQuery } from '@tanstack/react-query';
import { getSupabase } from '@/src/lib/supabase';
import { recordKeys } from './queryKeys';
import { fetchRecordContext } from './record-context';

// 훅은 연결만 한다. 읽기 로직은 record-context.ts.
// 촬영을 시작할 때마다 새로 읽는다(gcTime 0): 기록 제한 안내가 낡은 캐시로 틀리지 않게 한다.
export const useRecordContext = (challengeId: string, userId: string | null) =>
  useQuery({
    queryKey: recordKeys.context(challengeId, userId ?? ''),
    queryFn: () => fetchRecordContext(getSupabase(), challengeId, userId ?? ''),
    enabled: userId !== null,
    gcTime: 0,
  });

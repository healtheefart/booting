import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { isDayKey } from './parsers';
import { fetchReel } from './queries';
import { reelKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기는 queries.ts, 키는 queryKeys.ts.
// 서명 URL이 캐시에 오래 남지 않게 화면을 떠나면 캐시를 비운다. 다시 들어오면 새 기록과 새 URL로 불러온다.
export const useReel = (challengeId: string, userId: string, day: string) =>
  useQuery({
    queryKey: reelKeys.day(challengeId, userId, day),
    queryFn: () => fetchReel(getSupabase(), challengeId, userId, day),
    enabled: isDayKey(day),
    gcTime: 0,
  });

import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { isDayKey } from './parsers';
import { fetchReel } from './queries';
import { fetchReelTitle } from './title';
import { reelKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기는 queries.ts, 키는 queryKeys.ts.
// 서명 URL이 캐시에 오래 남지 않게 화면을 떠나면 캐시를 비운다. 다시 들어오면 새 기록과 새 URL로 불러온다.
// viewerId: 지금 보는 사람. 영상 주인과 같으면 내 영상이라 my_day_clips에서 읽는다(나간 그룹 포함, MY-R4).
export const useReel = (challengeId: string, userId: string, day: string, viewerId: string | null = null) =>
  useQuery({
    queryKey: reelKeys.day(challengeId, userId, day),
    queryFn: () => fetchReel(getSupabase(), challengeId, userId, day, viewerId),
    enabled: isDayKey(day),
    gcTime: 0,
    // 재조회로 서명 URL이 바뀌면 재생이 처음부터 다시 시작되므로, 화면에 있는 동안은 다시 읽지 않는다.
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

// 저장·공유 파일 제목(REEL-R6). 못 읽어도 null로 끝나므로 오류 재시도 없이 한 번만 읽는다.
export const useReelTitle = (challengeId: string, userId: string, day: string, viewerId: string | null) =>
  useQuery({
    queryKey: reelKeys.title(challengeId, userId, day, viewerId),
    queryFn: () => fetchReelTitle(getSupabase(), challengeId, userId, day, viewerId as string),
    enabled: viewerId !== null && isDayKey(day),
    staleTime: Infinity,
  });

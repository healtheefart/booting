import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { isDayKey } from '../parsers';
import { reelKeys } from '../queryKeys';
import { fetchMemberDays, signCellPaths, type MemberClip, type MemberDayScope } from './queries';

// 훅은 연결만 한다. 읽기는 queries.ts.
// 화면을 떠나면 캐시를 비운다(서명 URL이 오래 남지 않게). 목록은 앱이 앞으로 올 때 다시 읽지 않는다(재생이 처음부터 다시 시작되므로).

export const useMemberDays = (scope: MemberDayScope, day: string) =>
  useQuery({
    queryKey: reelKeys.memberDay(scope.groupId, scope.challengeId, day),
    queryFn: () => fetchMemberDays(getSupabase(), scope, day),
    enabled: isDayKey(day),
    gcTime: 0,
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

/** 한 칸의 서명 URL 쿼리. 화면에 보이는 칸만 요청한다(REEL-R16). */
export const cellUrlQuery = (clips: MemberClip[], visible: boolean) => ({
  queryKey: reelKeys.memberDayUrls(clips.map((c) => c.recordId)),
  queryFn: () => signCellPaths(getSupabase(), clips),
  enabled: visible && clips.length > 0,
  gcTime: 0,
  // 서명 URL은 1시간이다. 그 안에서는 다시 받지 않는다.
  staleTime: 30 * 60 * 1000,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
});

export const useCellUrls = (clips: MemberClip[], visible: boolean) => useQuery(cellUrlQuery(clips, visible));

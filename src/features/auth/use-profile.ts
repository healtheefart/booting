import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/src/lib/supabase';
import { largeTextMutationOptions } from './large-text-mutation';
import { fetchProfile, updateLargeText } from './profile';
import { authKeys } from './queryKeys';

// 내 프로필(서버 상태는 TanStack Query). 로직은 profile.ts·large-text-mutation.ts, 여기는 훅 연결만 한다.
export function useProfileQuery(uid: string | null) {
  return useQuery({
    queryKey: authKeys.profile(uid ?? ''),
    queryFn: () => fetchProfile(getSupabase(), uid ?? ''),
    enabled: uid !== null,
  });
}

/** 큰 글씨 토글: 화면은 바로 바꾸고(AUTH-R6), 저장이 실패하면 되돌린다. */
export function useSetLargeTextMutation(uid: string) {
  const queryClient = useQueryClient();
  return useMutation(largeTextMutationOptions(queryClient, uid, (value) => updateLargeText(getSupabase(), uid, value)));
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/src/lib/supabase';
import { fetchProfile, updateLargeText, type Profile } from './profile';
import { authKeys } from './queryKeys';

// 내 프로필(서버 상태는 TanStack Query). 로직은 profile.ts(테스트됨), 여기는 훅 연결만 한다.
export function useProfile(uid: string | null) {
  return useQuery({
    queryKey: authKeys.profile(uid ?? ''),
    queryFn: () => fetchProfile(getSupabase(), uid ?? ''),
    enabled: uid !== null,
  });
}

/** 큰 글씨 토글: 화면은 바로 바꾸고(AUTH-R6), 저장이 실패하면 되돌린다. */
export function useSetLargeText(uid: string) {
  const queryClient = useQueryClient();
  const key = authKeys.profile(uid);
  return useMutation({
    mutationFn: (value: boolean) => updateLargeText(getSupabase(), uid, value),
    onMutate: async (value) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Profile | null>(key);
      if (previous) queryClient.setQueryData<Profile>(key, { ...previous, large_text: value });
      return { previous };
    },
    onError: (_err, _value, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

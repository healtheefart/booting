import type { QueryClient } from '@tanstack/react-query';
import type { Profile } from './profile';
import { authKeys } from './queryKeys';

// 큰 글씨 토글의 낙관적 반영(AUTH-R6): 화면은 바로 바꾸고, 저장이 실패하면 되돌리고, 끝나면 다시 읽는다.
export function largeTextMutationOptions(
  queryClient: QueryClient,
  uid: string,
  save: (value: boolean) => Promise<void>,
) {
  const key = authKeys.profile(uid);
  return {
    mutationFn: save,
    onMutate: async (value: boolean) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Profile | null>(key);
      if (previous) queryClient.setQueryData<Profile>(key, { ...previous, large_text: value });
      return { previous };
    },
    onError: (_err: unknown, _value: boolean, context: { previous: Profile | null | undefined } | undefined) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  };
}

import type { QueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { runOptimisticToggle } from './flow';
import { toggleReaction } from './queries';
import { socialKeys } from './queryKeys';
import type { ReactionKind, ReactionSummary } from './reactions';
import { targetKey, type SocialTarget } from './target';

/**
 * 리액션 토글 뮤테이션 옵션(SOC-R1). `scope`가 같은 뮤테이션은 차례로 실행되므로, 같은 대상을 빠르게 두 번 눌러도
 * toggle_reaction 호출이 겹치지 않는다(겹치면 서버가 둘 다 insert로 판단할 수 있다).
 */
export function reactionToggleOptions(queryClient: QueryClient, target: SocialTarget) {
  const queryKey = socialKeys.reactions(target);
  return {
    scope: { id: targetKey(target) },
    mutationFn: (kind: ReactionKind) =>
      runOptimisticToggle(kind, {
        cancel: () => queryClient.cancelQueries({ queryKey }),
        getCurrent: () => queryClient.getQueryData<ReactionSummary[]>(queryKey),
        setSummary: (s) => queryClient.setQueryData(queryKey, s),
        call: () => toggleReaction(getSupabase(), target, kind),
        invalidate: () => void queryClient.invalidateQueries({ queryKey }),
      }),
  };
}

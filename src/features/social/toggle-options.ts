import type { QueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { runOptimisticToggle } from './flow';
import { messageSummaryOf, withMessageSummary, type MessageSocial } from './message-batch';
import { refreshMessageSocial } from './message-social-load';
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

/**
 * 채팅 메시지 리액션 토글(SOC-R1). 묶음 캐시(`batchKey`)의 그 메시지 요약만 낙관적으로 바꾸고, 끝나면(성공·실패 모두) 묶음을 다시 읽는다.
 * 같은 메시지는 scope로 직렬화한다.
 */
export function messageReactionToggleOptions(
  queryClient: QueryClient,
  batchKey: readonly unknown[],
  messageId: string,
  me: string,
) {
  const target: SocialTarget = { type: 'message', messageId };
  return {
    scope: { id: targetKey(target) },
    mutationFn: (kind: ReactionKind) =>
      runOptimisticToggle(kind, {
        cancel: () => queryClient.cancelQueries({ queryKey: batchKey }),
        getCurrent: () => messageSummaryOf(queryClient.getQueryData<MessageSocial>(batchKey), messageId, me),
        setSummary: (s) =>
          queryClient.setQueryData<MessageSocial | undefined>(batchKey, (old) => withMessageSummary(old, messageId, s)),
        call: () => toggleReaction(getSupabase(), target, kind),
        // 그 메시지 하나만 다시 읽어 바꿔 넣는다(묶음 전체를 다시 읽지 않는다)
        invalidate: () => void refreshMessageSocial(queryClient, batchKey, messageId, me),
      }),
  };
}

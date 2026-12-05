import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { getSupabase } from '@/src/lib/supabase';

import { batchIds } from './message-batch';
import { loadMissingMessageSocial } from './message-social-load';
import { fetchIsMember, fetchMessageSocial, fetchReactions } from './queries';
import { socialKeys } from './queryKeys';
import { messageReactionToggleOptions, reactionToggleOptions } from './toggle-options';
import type { SocialTarget } from './target';

// 훅은 연결만 한다. 읽기·쓰기는 queries.ts, 낙관적 토글 흐름은 flow.ts, 키는 queryKeys.ts.
// 폴링·Realtime은 쓰지 않는다. 화면을 열 때와 쓰기가 끝난 뒤 무효화로 새로 읽는다.

export const useReactions = (target: SocialTarget, me: string | null) =>
  useQuery({
    queryKey: socialKeys.reactions(target),
    queryFn: () => fetchReactions(getSupabase(), target, me as string),
    enabled: me !== null,
  });

/** 리액션 토글(SOC-R1). 결과 `{ok:false, message}`면 화면은 되돌린 뒤이고 서버 값으로 다시 읽는 중이다. */
export function useToggleReaction(target: SocialTarget) {
  const queryClient = useQueryClient();
  return useMutation(reactionToggleOptions(queryClient, target));
}

/** 내가 그 챌린지 그룹의 현재 멤버인지(SOC-R4). 나간 그룹이면 리액션 칸을 그리지 않는다. */
export const useIsMember = (challengeId: string, userId: string | null) =>
  useQuery({
    queryKey: socialKeys.member(challengeId, userId),
    queryFn: () => fetchIsMember(getSupabase(), challengeId, userId as string),
    enabled: userId !== null,
  });

/**
 * 채팅 메시지들의 리액션(SOC-R1). 그룹 기준 고정 키 하나에 불러온 메시지 id 묶음으로 한 번에 읽는다(메시지마다 읽지 않는다).
 * 화면에 포커스가 있을 때만 읽고, 다시 포커스를 받으면 불러온 전체를 새로 읽는다(Realtime·폴링 없음). 메시지가 늘면 새 id만 추가로 읽는다.
 */
export const useMessageSocial = (groupId: string, messageIds: string[], me: string | null, focused: boolean) => {
  const queryClient = useQueryClient();
  const ids = batchIds(messageIds);
  const key = socialKeys.messageBatch(groupId);
  const enabled = me !== null && ids.length > 0 && focused;
  const inflight = useRef(new Set<string>());
  const query = useQuery({
    queryKey: key,
    queryFn: () => fetchMessageSocial(getSupabase(), ids, me as string),
    enabled,
  });
  // 메시지가 늘면 새로 생긴 id만 추가로 읽어 합친다(전체를 다시 읽지 않는다).
  const idsKey = ids.join(',');
  useEffect(() => {
    if (enabled)
      void loadMissingMessageSocial(
        queryClient,
        socialKeys.messageBatch(groupId),
        idsKey === '' ? [] : idsKey.split(','),
        me as string,
        inflight.current,
      );
  }, [enabled, idsKey, groupId, me, queryClient, query.dataUpdatedAt]);
  return query;
};

export function useToggleMessageReaction(batchKey: readonly unknown[], messageId: string, me: string) {
  const queryClient = useQueryClient();
  return useMutation(messageReactionToggleOptions(queryClient, batchKey, messageId, me));
}

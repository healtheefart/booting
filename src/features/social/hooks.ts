import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { addComment, deleteComment, fetchComments, fetchIsMember, fetchReactions } from './queries';
import { socialKeys } from './queryKeys';
import { reactionToggleOptions } from './toggle-options';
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

/** 댓글 목록. 개수를 보여 주려고 화면을 열 때 한 번 읽고(`enabled`로 멤버일 때만), 쓰기 뒤 무효화로 새로 읽는다. */
export const useComments = (target: SocialTarget, enabled: boolean) =>
  useQuery({
    queryKey: socialKeys.comments(target),
    queryFn: () => fetchComments(getSupabase(), target),
    enabled,
  });

/** `id`는 화면이 보내기 전에 만들어 재시도에도 같은 값을 쓴다(SOC-R2). */
export function useAddComment(target: SocialTarget) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; body: string }) => addComment(getSupabase(), target, v.id, v.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: socialKeys.comments(target) }),
  });
}

export function useDeleteComment(target: SocialTarget) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteComment(getSupabase(), id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: socialKeys.comments(target) }),
  });
}

/** 내가 그 챌린지 그룹의 현재 멤버인지(SOC-R4). 나간 그룹이면 리액션·댓글 칸을 그리지 않는다. */
export const useIsMember = (challengeId: string, userId: string | null) =>
  useQuery({
    queryKey: socialKeys.member(challengeId, userId),
    queryFn: () => fetchIsMember(getSupabase(), challengeId, userId as string),
    enabled: userId !== null,
  });

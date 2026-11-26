import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { getSupabase } from '@/src/lib/supabase';

import { fetchChatMuted, fetchUnreadCounts, markRead, setChatMuted } from './queries';
import { chatKeys } from './queryKeys';
import { createReadThrottle } from './unread';

/** 그룹 id → 안 읽은 수(CHAT-R12). 앱이 앞으로 올 때와 읽음 갱신 뒤에 다시 읽는다(폴링 없음). */
export const useUnreadCounts = (enabled = true) =>
  useQuery({ queryKey: chatKeys.unread(), queryFn: () => fetchUnreadCounts(getSupabase()), enabled });

/**
 * 채팅을 보는 동안 읽음 갱신(CHAT-R12). 열 때 한 번, 그 뒤 `touch`(새 메시지 받음)는 5초에 한 번으로 줄인다.
 * 화면을 떠나면 밀린 것을 바로 보낸다. 갱신하면 안 읽은 수를 다시 읽는다.
 */
export function useMarkRead(groupId: string): () => void {
  const qc = useQueryClient();
  const throttle = useMemo(
    () =>
      createReadThrottle(async () => {
        await markRead(getSupabase(), groupId);
        void qc.invalidateQueries({ queryKey: chatKeys.unread() });
      }, Date.now),
    [qc, groupId],
  );
  useEffect(() => {
    throttle.touch();
    return () => void throttle.flush();
  }, [throttle]);
  return throttle.touch;
}

/** 내 채팅 알림 끄기 상태(CHAT-R10) */
export const useChatMuted = (groupId: string, userId: string | null) =>
  useQuery({
    queryKey: chatKeys.muted(groupId),
    queryFn: () => fetchChatMuted(getSupabase(), groupId, userId ?? ''),
    enabled: userId !== null,
  });

/** 채팅 알림 끄기·켜기(CHAT-R10). 성공하면 상태 캐시를 그 값으로 바꾼다. */
export function useSetChatMuted(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (muted: boolean) => setChatMuted(getSupabase(), groupId, muted),
    onSuccess: (_: void, muted: boolean) => qc.setQueryData(chatKeys.muted(groupId), muted),
  });
}

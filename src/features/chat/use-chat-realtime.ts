import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getSupabase } from '@/src/lib/supabase';

import { prependMessages, type MessagePages } from './message-pages';
import { fetchMessagesPage, fetchMessagesSince, parseMessageRow } from './queries';
import { chatKeys } from './queryKeys';
import { resyncMessages } from './resync';

/** Realtime 채널 이름(03-chat 설계) */
export const chatChannelName = (groupId: string) => `group:${groupId}:messages`;

/**
 * 채팅 화면이 열려 있는 동안 그 그룹 새 메시지를 Realtime으로 받는다(CHAT-R3). 폴링하지 않는다.
 * 채널이 (다시) 붙거나 앱이 앞으로 오면 끊긴 동안의 메시지를 다시 받는다. 화면을 떠나면 구독을 푼다.
 * `onReceived`는 새 메시지를 받았을 때(읽음 갱신용) 부른다.
 */
export function useChatRealtime(groupId: string, onReceived: () => void): void {
  const qc = useQueryClient();
  useEffect(() => {
    const client = getSupabase();
    const key = chatKeys.messages(groupId);
    const update = (fn: (d: MessagePages | undefined) => MessagePages | undefined) =>
      qc.setQueryData<MessagePages>(key, fn);
    const resync = () =>
      resyncMessages({
        get: () => qc.getQueryData<MessagePages>(key),
        update,
        fetchSince: (since) => fetchMessagesSince(client, groupId, since),
        fetchLatest: () => fetchMessagesPage(client, groupId, null),
        reset: () => void qc.invalidateQueries({ queryKey: key }),
        onReceived,
      }).catch(() => false); // 다음 연결·앞으로 옴에서 다시 받는다

    const channel = client
      .channel(chatChannelName(groupId))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `group_id=eq.${groupId}` },
        (payload: { new: unknown }) => {
          const m = parseMessageRow(payload.new);
          if (!m) return;
          update((d) => prependMessages(d, [m]));
          onReceived();
        },
      )
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') void resync();
      });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resync();
    });
    return () => {
      sub.remove();
      void client.removeChannel(channel);
    };
  }, [qc, groupId, onReceived]);
}

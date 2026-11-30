import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useBlockedIds } from '@/src/features/social';
import { getSupabase } from '@/src/lib/supabase';

import { realtimeBlockAction } from './blocked';
import { prependMessages, type MessagePages } from './message-pages';
import { fetchMessagesPage, fetchMessagesSince, parseMessageRow } from './queries';
import { chatKeys } from './queryKeys';
import { resyncMessages } from './resync';

/** Realtime 채널 이름 앞부분(03-chat 설계). 실제 topic은 마운트마다 뒤에 고유한 번호를 붙인다. */
export const chatChannelName = (groupId: string) => `group:${groupId}:messages`;

// realtime-js는 같은 topic이면 이미 있는 채널을 돌려준다. 같은 그룹 채팅이 두 번 열리거나 빠르게 다시 열릴 때
// 한쪽의 removeChannel이 다른 쪽 구독을 끊지 않도록 마운트마다 다른 topic을 쓴다.
let mountSeq = 0;

const update = (qc: QueryClient, groupId: string) => (fn: (d: MessagePages | undefined) => MessagePages | undefined) =>
  qc.setQueryData<MessagePages>(chatKeys.messages(groupId), fn);

/** 캐시의 가장 최근 서버 행 이후를 다시 받는다. 실패하면 다음 연결·앞으로 옴에서 다시 받는다. */
const resync = (qc: QueryClient, groupId: string, onReceived: () => void) => {
  const client = getSupabase();
  return resyncMessages({
    get: () => qc.getQueryData<MessagePages>(chatKeys.messages(groupId)),
    update: update(qc, groupId),
    fetchSince: (since) => fetchMessagesSince(client, groupId, since),
    fetchLatest: () => fetchMessagesPage(client, groupId, null),
    onReceived,
  }).catch(() => false);
};

/**
 * 채팅 화면이 열려 있는 동안 그 그룹 새 메시지를 Realtime으로 받는다(CHAT-R3). 폴링하지 않는다.
 * 채널이 (다시) 붙거나 앱이 앞으로 오면 끊긴 동안의 메시지를 다시 받는다. 화면을 떠나면 구독을 푼다.
 * `loaded`(첫 조회 끝)가 되면 한 번 더 다시 받는다: 첫 조회 중에는 캐시가 없어 Realtime 이벤트를 합칠 수 없고,
 * SUBSCRIBED가 첫 조회보다 먼저 오면 그때의 다시 받기도 건너뛰기 때문이다.
 * `onReceived`는 새 메시지를 받았을 때(읽음 갱신용) 부른다.
 * 차단(SOC-R12): Realtime 행에는 is_blocked_sender가 없어 내 차단 목록으로 붙인다(realtimeBlockAction).
 */
export function useChatRealtime(groupId: string, onReceived: () => void, loaded: boolean): void {
  const qc = useQueryClient();
  // 구독을 다시 맺지 않고 최신 차단 목록을 읽도록 ref에 둔다.
  const blockedIds = useBlockedIds();
  const blockedRef = useRef(blockedIds);
  useEffect(() => {
    blockedRef.current = blockedIds;
  }, [blockedIds]);
  useEffect(() => {
    const client = getSupabase();
    const channel = client
      .channel(`${chatChannelName(groupId)}:${++mountSeq}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `group_id=eq.${groupId}` },
        (payload: { new: unknown }) => {
          const m = parseMessageRow(payload.new);
          if (!m) return;
          const action = realtimeBlockAction(m, blockedRef.current);
          if (action.kind === 'resync') {
            void resync(qc, groupId, onReceived);
            return;
          }
          update(qc, groupId)((d) => prependMessages(d, [action.message]));
          onReceived();
        },
      )
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') void resync(qc, groupId, onReceived);
      });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resync(qc, groupId, onReceived);
    });
    return () => {
      sub.remove();
      void client.removeChannel(channel);
    };
  }, [qc, groupId, onReceived]);

  useEffect(() => {
    if (!loaded) return;
    void resync(qc, groupId, onReceived);
  }, [qc, groupId, onReceived, loaded]);
}

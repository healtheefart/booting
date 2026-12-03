import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { LoadingView, MessageView } from '@/components/state';
import { AppText } from '@/components/ui';
import { getSupabase } from '@/src/lib/supabase';
import { lightColors, space } from '@/src/lib/theme';

import { Composer } from './Composer';
import type { ChatMessage } from './message-cache';
import { flattenPages } from './message-pages';
import { MessageList } from './MessageList';
import { pickChatPhoto } from './photo/native-picker';
import { resolveSystemRoute } from './queries';
import { chatStrings as s } from './strings';
import { useChatMessages } from './use-chat-messages';
import { useChatRealtime } from './use-chat-realtime';
import { useSendMessage } from './use-send-message';
import { useMarkRead } from './use-unread-counts';
import { useViewingChat } from './viewing-store';

// 그룹 채팅(CHAT-R1~R6, R8, R12). 그룹 홈의 [채팅] 구분에 들어간다.
// 열려 있는 동안: Realtime 구독. 화면 포커스가 있는 동안: 읽음 갱신(5초에 한 번), 보고 있는 그룹 표시(같은 그룹 알림 숨김).
// 이동은 화면(app/)이 한다(`onNavigate`).
export function ChatRoom({
  groupId,
  myId,
  nameOf,
  onNavigate,
}: {
  groupId: string;
  myId: string;
  nameOf: (userId: string | null) => string;
  onNavigate: (path: string) => void;
}) {
  const query = useChatMessages(groupId);
  const sender = useSendMessage(groupId, myId);
  // 채팅 위에 다른 화면(챌린지 상세, 그룹 정보 등)이 열려 있으면 보는 중이 아니다(읽음 갱신·알림 숨김 안 함)
  const focused = useIsFocused();
  const touchRead = useMarkRead(groupId, focused);
  useChatRealtime(groupId, touchRead, query.isSuccess);
  useViewingChat(groupId, focused);
  const [notice, setNotice] = useState<string | null>(null);

  if (query.isPending) return <LoadingView label={s.loading} />;
  if (query.isError) {
    return (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  }

  const openSystem = async (m: ChatMessage) => {
    setNotice(null);
    try {
      const path = await resolveSystemRoute(getSupabase(), m);
      if (path) onNavigate(path);
      else setNotice(s.recordGone);
    } catch {
      setNotice(s.loadFailed);
    }
  };

  const pickPhoto = async () => {
    setNotice(null);
    try {
      const photo = await pickChatPhoto();
      if (photo) sender.sendImage(photo.uri, { tooLarge: photo.tooLarge });
    } catch {
      setNotice(s.photoPickFailed);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {notice ? (
        <AppText color={lightColors.danger} accessibilityRole="alert" style={{ paddingHorizontal: space.screen }}>
          {notice}
        </AppText>
      ) : null}
      <MessageList
        groupId={groupId}
        messages={flattenPages(query.data)}
        myId={myId}
        nameOf={nameOf}
        loadingOlder={query.isFetchingNextPage}
        onLoadOlder={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
        }}
        onResend={sender.retry}
        onRemove={sender.remove}
        onOpenSystem={(m) => void openSystem(m)}
        active={focused}
      />
      <Composer onSend={sender.send} onPickPhoto={() => void pickPhoto()} />
    </View>
  );
}

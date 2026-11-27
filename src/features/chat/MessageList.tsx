import { ActivityIndicator, FlatList, View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import type { ChatMessage } from './message-cache';
import { MessageBubble } from './MessageBubble';
import { chatStrings as s } from './strings';
import { SystemMessage } from './SystemMessage';

// 메시지 목록(CHAT-R4, R6). 최신이 아래에 오는 역순 가상화 리스트. 위로 올리면 이전 대화를 불러온다.
export function MessageList({
  messages,
  myId,
  nameOf,
  loadingOlder,
  onLoadOlder,
  onResend,
  onRemove,
  onOpenSystem,
}: {
  /** 최신이 앞 */
  messages: ChatMessage[];
  myId: string;
  nameOf: (userId: string | null) => string;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onResend: (id: string) => void;
  onRemove: (id: string) => void;
  onOpenSystem: (m: ChatMessage) => void;
}) {
  if (messages.length === 0) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <AppText color={colors.muted} style={{ textAlign: 'center' }}>
          {s.empty}
        </AppText>
      </View>
    );
  }
  return (
    <FlatList
      inverted
      data={messages}
      keyExtractor={(m) => m.id}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      keyboardShouldPersistTaps="handled"
      onEndReached={onLoadOlder}
      onEndReachedThreshold={0.3}
      ListFooterComponent={loadingOlder ? <ActivityIndicator accessibilityLabel={s.loadingOlder} /> : undefined}
      renderItem={({ item }) =>
        item.type === 'system' ? (
          <SystemMessage message={item} onOpen={() => onOpenSystem(item)} />
        ) : (
          <MessageBubble
            message={item}
            name={nameOf(item.sender_id)}
            mine={item.sender_id === myId}
            onResend={() => onResend(item.id)}
            onRemove={() => onRemove(item.id)}
          />
        )
      }
    />
  );
}

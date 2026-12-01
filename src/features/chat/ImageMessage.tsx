import { ActivityIndicator, Image, View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import { chatImagePath } from './image';
import type { ChatMessage } from './message-cache';
import { chatStrings as s } from './strings';
import { useChatImageUrl } from './use-chat-image';

// 사진 말풍선(CHAT-R5). 보내는 중에는 기기 파일을, 저장된 사진은 서명 URL로만 보여 준다.
// 접근성 레이블은 말풍선(MessageBubble)이 단다.
export function ImageMessage({ message }: { message: ChatMessage }) {
  const local = message.localUri ?? null;
  const signed = useChatImageUrl(chatImagePath(message.group_id, message.id), local === null);
  const uri = local ?? signed.data ?? null;
  return (
    <View
      style={{
        width: 200,
        height: 200,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
      ) : signed.isPending && signed.fetchStatus !== 'idle' ? (
        <ActivityIndicator />
      ) : (
        <AppText size={14} color={colors.muted} style={{ textAlign: 'center', padding: 8 }}>
          {s.photoLoadFailed}
        </AppText>
      )}
    </View>
  );
}

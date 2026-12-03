import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { lightColors, radius, space } from '@/src/lib/theme';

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
    <View style={styles.frame}>
      {uri ? (
        <Image source={{ uri }} style={styles.image} resizeMode="cover" />
      ) : signed.isPending && signed.fetchStatus !== 'idle' ? (
        <ActivityIndicator color={lightColors.accent} />
      ) : (
        <View style={styles.failed}>
          <Icon name="image" color={lightColors.textMuted} />
          <AppText variant="caption" color={lightColors.textMuted} style={styles.failedText}>
            {s.photoLoadFailed}
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: 200,
    height: 200,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: lightColors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: { width: '100%', height: '100%' },
  failed: { alignItems: 'center', gap: space.xs, padding: space.sm },
  failedText: { textAlign: 'center' },
});

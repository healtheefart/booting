import { Pressable, View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import type { ChatMessage } from './message-cache';
import { formatMessageTime } from './message-time';
import { chatStrings as s } from './strings';
import { socialAccessibility, type MessageSocialActions } from './social-actions';
import { isSystemOpenable } from './system-route';

// 안내(system) 메시지(CHAT-R6). 가운데 정렬 안내 형태로, 기록 소식·챌린지 안내는 눌러서 연다.
export function SystemMessage({
  message,
  onOpen,
  socialActions,
}: {
  message: ChatMessage;
  onOpen: () => void;
  socialActions?: MessageSocialActions;
}) {
  const body = message.body ?? '';
  const time = formatMessageTime(message.created_at);
  const text = (
    <AppText size={14} color={colors.muted} style={{ textAlign: 'center' }}>
      {body}
    </AppText>
  );
  if (!isSystemOpenable(message)) {
    return (
      <View
        accessible
        accessibilityLabel={`${body}, ${time}`}
        {...socialAccessibility(socialActions)}
        style={{ alignItems: 'center', paddingVertical: 4 }}
      >
        {text}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${body}, ${time}`}
      accessibilityHint={s.systemOpenHint}
      {...socialAccessibility(socialActions)}
      onPress={onOpen}
      style={{
        alignSelf: 'center',
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      {text}
    </Pressable>
  );
}

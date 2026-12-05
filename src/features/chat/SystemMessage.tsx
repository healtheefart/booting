import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { control, lightColors, radius, space, touch } from '@/src/lib/theme';

import type { ChatMessage } from './message-cache';
import { formatMessageTime } from './message-time';
import { chatStrings as s } from './strings';
import { socialAccessibility, type MessageSocialActions } from './social-actions';
import { isSystemOpenable } from './system-route';

// 안내(system) 메시지(CHAT-R6). 기록 소식·챌린지 안내는 눌러서 연다.
// 열 수 있는 것은 "쌓이는 기록"으로 보이게 흰 카드 왼쪽에 fill 띠와 아이콘을 둔다(디자인 중심 1).
// 띠·아이콘은 장식이라 화면 낭독기에서 숨기고, 카드 전체가 `${본문}, ${시간}` 하나로 읽힌다.
// 열 수 없는 안내(입장·나가기 등)는 가운데 작은 알약으로 둔다. 둘 다 길게 누르면 [답장] 메뉴(CHAT-R19).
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
  if (!isSystemOpenable(message)) {
    const Notice = socialActions?.onLongPress ? Pressable : View;
    return (
      // 누르기 동작은 없다(버튼 아님). 길게 누르기 메뉴가 있을 때만 그것을 받으려고 Pressable로 감싼다.
      <Notice
        accessible
        accessibilityLabel={`${body}, ${time}`}
        {...socialAccessibility(socialActions)}
        {...(socialActions?.onLongPress ? { onLongPress: socialActions.onLongPress } : {})}
        style={styles.noticeWrap}
      >
        <View style={styles.pill}>
          <AppText variant="caption" color={lightColors.textMuted} style={styles.center}>
            {body}
          </AppText>
        </View>
      </Notice>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${body}, ${time}`}
      accessibilityHint={s.systemOpenHint}
      {...socialAccessibility(socialActions)}
      onPress={onOpen}
      onLongPress={socialActions?.onLongPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.stripe} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
      <View style={styles.iconCircle} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Icon
          name={message.ref_type === 'challenge' ? 'challenges' : 'record'}
          size={ICON_SIZE}
          color={lightColors.accent}
        />
      </View>
      <View style={styles.body}>
        <AppText variant="body">{body}</AppText>
        <AppText variant="caption" color={lightColors.textMuted}>
          {time}
        </AppText>
      </View>
      <Icon name="forward" size={ICON_SIZE} color={lightColors.textMuted} />
    </Pressable>
  );
}

const ICON_SIZE = control.iconSize - space.xs;
const CIRCLE = touch.min - space.xs;

const styles = StyleSheet.create({
  pressed: { backgroundColor: lightColors.surfaceMuted },
  noticeWrap: { alignItems: 'center', paddingVertical: space.xs },
  pill: {
    backgroundColor: lightColors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    maxWidth: '90%',
  },
  center: { textAlign: 'center' },
  card: {
    alignSelf: 'stretch',
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingRight: space.md,
    backgroundColor: lightColors.surface,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  stripe: { alignSelf: 'stretch', width: space.xs, backgroundColor: lightColors.fill },
  iconCircle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    marginVertical: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: lightColors.accentSoft,
  },
  body: { flex: 1, gap: space.xs, paddingVertical: space.md },
});

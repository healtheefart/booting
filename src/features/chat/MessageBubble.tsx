import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton, AppText } from '@/components/ui';
import { lightColors, radius, space } from '@/src/lib/theme';

import { bubbleState } from './bubble-state';
import { ImageMessage } from './ImageMessage';
import type { ChatMessage } from './message-cache';
import { formatMessageTime } from './message-time';
import { chatStrings as s } from './strings';
import { socialAccessibility, type MessageSocialActions } from './social-actions';

// 말풍선(CHAT-R1, R2, R5, R9). 사진 메시지는 본문 대신 사진(ImageMessage)을 보여 준다.
// 내 메시지는 오른쪽, 다른 사람 메시지는 왼쪽에 이름과 함께.
// 보내는 중·실패를 표시하고, 실패하면 다시 보내기·삭제 버튼을 보여 준다(판정은 bubble-state.ts).
// 2MB를 넘어 보낼 수 없는 사진은 안내 한 줄과 삭제만 보여 준다(#195).
// 접근성 레이블은 '{닉네임}, {오전 9:12}, {본문}'. 긴 단어도 말풍선 안에서 줄바꿈되게 너비를 제한한다.
// 길게 누르면 메뉴([답장] CHAT-R19, 남의 메시지면 신고·차단 SOC-R5, R6)를 연다. 화면 읽기 사용자는 접근성 동작으로 고른다.
// 답장 메시지면 말풍선 위에 원래 것(quote, ReplyQuote)을 작게 보인다. 따로 누를 수 있게 말풍선 Pressable 밖에 둔다.
export function MessageBubble({
  message,
  name,
  mine,
  onResend,
  onRemove,
  socialActions,
  quote,
}: {
  message: ChatMessage;
  name: string;
  mine: boolean;
  onResend: () => void;
  onRemove: () => void;
  /** 서버에 저장된 메시지만: 화면 읽기(스크린 리더)용 [반응 남기기]·[차단](남의 메시지) 동작 */
  socialActions?: MessageSocialActions;
  /** 답장에 붙은 원래 것(CHAT-R19) */
  quote?: ReactNode;
}) {
  const time = formatMessageTime(message.created_at);
  const isImage = message.type === 'image';
  const body = isImage ? s.photo : (message.body ?? '');
  const { status, notice, canResend, canRemove } = bubbleState(message);
  const label = s.messageLabel(name, time, body) + (status ? `, ${status}` : '') + (notice ? `, ${notice}` : '');
  return (
    <View style={[styles.wrap, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
      {quote ? <View style={styles.quote}>{quote}</View> : null}
      <Pressable
        accessible
        accessibilityLabel={label}
        {...socialAccessibility(socialActions)}
        onLongPress={socialActions?.onLongPress ?? socialActions?.onMenu}
        style={styles.press}
      >
        {mine ? null : (
          <AppText variant="caption" color={lightColors.textMuted}>
            {name}
          </AppText>
        )}
        {isImage ? (
          <View style={{ opacity: message.status === 'pending' ? 0.7 : 1 }}>
            <ImageMessage message={message} />
          </View>
        ) : (
          <View
            style={[
              styles.bubble,
              {
                backgroundColor: mine ? lightColors.accent : lightColors.surface,
                opacity: message.status === 'pending' ? 0.7 : 1,
              },
            ]}
          >
            <AppText variant="body" color={mine ? lightColors.onAccent : lightColors.text} style={styles.shrink}>
              {body}
            </AppText>
          </View>
        )}
        <AppText
          variant="caption"
          color={message.status === 'failed' ? lightColors.danger : lightColors.textMuted}
          style={{ textAlign: mine ? 'right' : 'left' }}
        >
          {status ?? time}
        </AppText>
        {notice ? (
          <AppText variant="caption" color={lightColors.danger} style={{ textAlign: mine ? 'right' : 'left' }}>
            {notice}
          </AppText>
        ) : null}
      </Pressable>
      {canResend || canRemove ? (
        <View style={styles.actions}>
          {canResend ? (
            <AppButton variant="secondary" label={s.resend} accessibilityLabel={s.resendLabel} onPress={onResend} />
          ) : null}
          {canRemove ? (
            <AppButton
              variant="secondary"
              label={s.remove}
              accessibilityLabel={s.removeLabel}
              textColor={lightColors.danger}
              onPress={onRemove}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  press: { maxWidth: '85%', gap: space.xs },
  quote: { maxWidth: '85%' },
  bubble: { paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.lg },
  shrink: { flexShrink: 1 },
  actions: { flexDirection: 'row', gap: space.sm },
});

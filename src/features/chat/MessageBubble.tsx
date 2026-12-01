import { Pressable, View } from 'react-native';

import { AppButton, AppText, colors } from '@/components/ui';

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
// 남의 메시지는 길게 누르면 메뉴(차단, SOC-R6)를 연다. 화면 읽기 사용자는 접근성 동작으로 연다.
export function MessageBubble({
  message,
  name,
  mine,
  onResend,
  onRemove,
  socialActions,
}: {
  message: ChatMessage;
  name: string;
  mine: boolean;
  onResend: () => void;
  onRemove: () => void;
  /** 서버에 저장된 메시지만: 화면 읽기(스크린 리더)용 [반응 남기기]·[댓글 보기]·[차단](남의 메시지) 동작 */
  socialActions?: MessageSocialActions;
}) {
  const time = formatMessageTime(message.created_at);
  const isImage = message.type === 'image';
  const body = isImage ? s.photo : (message.body ?? '');
  const { status, notice, canResend, canRemove } = bubbleState(message);
  const label = s.messageLabel(name, time, body) + (status ? `, ${status}` : '') + (notice ? `, ${notice}` : '');
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 6 }}>
      <Pressable
        accessible
        accessibilityLabel={label}
        {...socialAccessibility(socialActions)}
        onLongPress={socialActions?.onMenu}
        style={{ maxWidth: '85%', gap: 2 }}
      >
        {mine ? null : (
          <AppText size={14} color={colors.muted}>
            {name}
          </AppText>
        )}
        {isImage ? (
          <View style={{ opacity: message.status === 'pending' ? 0.7 : 1 }}>
            <ImageMessage message={message} />
          </View>
        ) : (
          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 16,
              backgroundColor: mine ? colors.primary : colors.bg,
              borderWidth: 1,
              borderColor: mine ? colors.primary : colors.border,
              opacity: message.status === 'pending' ? 0.7 : 1,
            }}
          >
            <AppText color={mine ? colors.onPrimary : colors.text} style={{ flexShrink: 1 }}>
              {body}
            </AppText>
          </View>
        )}
        <AppText
          size={12}
          color={message.status === 'failed' ? colors.error : colors.muted}
          style={{ textAlign: mine ? 'right' : 'left' }}
        >
          {status ?? time}
        </AppText>
        {notice ? (
          <AppText size={14} color={colors.error} style={{ textAlign: mine ? 'right' : 'left' }}>
            {notice}
          </AppText>
        ) : null}
      </Pressable>
      {canResend || canRemove ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {canResend ? <AppButton label={s.resend} accessibilityLabel={s.resendLabel} onPress={onResend} /> : null}
          {canRemove ? (
            <AppButton
              label={s.remove}
              accessibilityLabel={s.removeLabel}
              background={colors.bg}
              textColor={colors.error}
              borderColor={colors.error}
              onPress={onRemove}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

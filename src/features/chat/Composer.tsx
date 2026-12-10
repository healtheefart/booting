import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { AppButton, AppText, useCompactText, useFontSize, useMaxFontScale } from '@/components/ui';
import { noteStrings } from '@/src/features/notes';
import { control, lightColors, radius, resolveFont, space, typeScale } from '@/src/lib/theme';

import { messageBodySchema } from './body-schema';
import { chatStrings as s } from './strings';

// 입력창(CHAT-R1, R5). 앞뒤 공백을 뗀 값이 비면 보내기를 끄고, 1,000자를 넘으면 안내한다. 검사는 DB가 다시 한다.
// [사진] 버튼은 사진 1장 고르기를 연다(onPickPhoto). [쪽지] 버튼은 쪽지 작성 창을 연다(onNote, NOTE-R1). 답장 중이면 입력창 위에 붙은 것(reply, ReplyQuote)을 보인다(CHAT-R19).
// 작은 화면에서도 입력창 폭이 남도록 양옆 버튼은 아이콘 없이 글자만 두고, 줄 옆 여백은 화면 여백보다 좁게 둔다.
// 입력창 최소 높이는 버튼 높이와 같다. 비어 있을 때는 한 줄 높이까지만 커져서, 큰 글씨에서 폭이 좁아
// 안내 글이 여러 줄로 접혀도 입력창이 메시지 목록을 가리지 않는다(#247). 글을 적기 시작하면 높이 160까지 늘어난다.
// 입력창에는 lineHeight를 주지 않는다(iOS 여러 줄 입력창에서 글자·커서가 줄 안에서 어긋난다).
export function Composer({
  onSend,
  onPickPhoto,
  onNote,
  reply,
}: {
  onSend: (body: string) => boolean;
  /** 없으면 [사진] 버튼을 두지 않는다(빈 1대1 방의 첫 메시지, GRP-R21) */
  onPickPhoto?: () => void;
  /** 없으면 [쪽지] 버튼을 두지 않는다 */
  onNote?: () => void;
  /** 입력창 위에 붙은 답장 대상(CHAT-R19). 떼기는 그 안의 [×]가 한다 */
  reply?: ReactNode;
}) {
  const [text, setText] = useState('');
  const fontSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale();
  // 큰 글씨에서는 입력창 폭이 좁아 안내를 짧게 보인다(#307). 화면 읽기 이름(inputLabel)은 그대로다.
  const compact = useCompactText();
  const { fontScale } = useWindowDimensions();
  // 화면에 그려지는 한 줄 높이: 앱 배율을 곱한 글씨 × OS 배율(상한까지) × 기본 줄 간격 + 위아래 여백
  const oneLineHeight = Math.max(
    control.buttonHeight,
    Math.ceil(fontSize * Math.min(fontScale, maxFontScale) * INPUT_LINE_RATIO + 2 * INPUT_PADDING_V),
  );
  const parsed = messageBodySchema.safeParse(text);
  const tooLong = !parsed.success && text.trim().length > 0;

  const submit = () => {
    if (onSend(text)) setText('');
  };

  return (
    <View style={styles.bar}>
      {reply ?? null}
      {tooLong ? (
        <AppText variant="caption" color={lightColors.danger} accessibilityRole="alert">
          {s.bodyTooLong}
        </AppText>
      ) : null}
      <View style={styles.row}>
        {onPickPhoto ? (
          <AppButton variant="secondary" label={s.photo} accessibilityLabel={s.photoLabel} onPress={onPickPhoto} />
        ) : null}
        {onNote ? (
          <AppButton
            variant="secondary"
            label={noteStrings.button}
            accessibilityLabel={noteStrings.buttonLabel}
            onPress={onNote}
          />
        ) : null}
        <TextInput
          maxFontSizeMultiplier={maxFontScale}
          value={text}
          onChangeText={setText}
          multiline
          placeholder={compact ? s.inputPlaceholderShort : s.inputPlaceholder}
          placeholderTextColor={lightColors.textMuted}
          accessibilityLabel={s.inputLabel}
          style={[styles.input, { fontSize, ...resolveFont('400') }, text.length === 0 && { maxHeight: oneLineHeight }]}
        />
        <AppButton label={s.send} accessibilityLabel={s.sendLabel} disabled={!parsed.success} onPress={submit} />
      </View>
    </View>
  );
}

// lineHeight를 주지 않은 입력창의 기본 줄 간격(글씨 크기의 약 1.2배)보다 조금 넉넉하게 잡아 한 줄이 잘리지 않게 한다.
export const INPUT_LINE_RATIO = 1.3;
const INPUT_PADDING_V = space.md;

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: lightColors.border,
    backgroundColor: lightColors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1,
    minHeight: control.buttonHeight,
    maxHeight: 160,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: INPUT_PADDING_V,
    backgroundColor: lightColors.surfaceMuted,
    color: lightColors.text,
  },
});

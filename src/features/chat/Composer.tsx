import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppButton, AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { lightColors, radius, space, typeScale } from '@/src/lib/theme';

import { messageBodySchema } from './body-schema';
import { chatStrings as s } from './strings';

// 입력창(CHAT-R1, R5). 앞뒤 공백을 뗀 값이 비면 보내기를 끄고, 1,000자를 넘으면 안내한다. 검사는 DB가 다시 한다.
// [사진] 버튼은 사진 1장 고르기를 연다(onPickPhoto).
export function Composer({ onSend, onPickPhoto }: { onSend: (body: string) => boolean; onPickPhoto: () => void }) {
  const [text, setText] = useState('');
  const fontSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale();
  const parsed = messageBodySchema.safeParse(text);
  const tooLong = !parsed.success && text.trim().length > 0;

  const submit = () => {
    if (onSend(text)) setText('');
  };

  return (
    <View style={styles.bar}>
      {tooLong ? (
        <AppText variant="caption" color={lightColors.danger} accessibilityRole="alert">
          {s.bodyTooLong}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <AppButton
          variant="secondary"
          icon="image"
          label={s.photo}
          accessibilityLabel={s.photoLabel}
          onPress={onPickPhoto}
        />
        <TextInput
          maxFontSizeMultiplier={maxFontScale}
          value={text}
          onChangeText={setText}
          multiline
          placeholder={s.inputPlaceholder}
          placeholderTextColor={lightColors.textMuted}
          accessibilityLabel={s.inputLabel}
          style={[styles.input, { fontSize }]}
        />
        <AppButton
          icon="send"
          label={s.send}
          accessibilityLabel={s.sendLabel}
          disabled={!parsed.success}
          onPress={submit}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: space.screen,
    paddingVertical: space.md,
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: lightColors.border,
    backgroundColor: lightColors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 160,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: lightColors.surfaceMuted,
    color: lightColors.text,
  },
});

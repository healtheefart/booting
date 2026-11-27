import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';

import { messageBodySchema } from './body-schema';
import { chatStrings as s } from './strings';

// 입력창(CHAT-R1). 앞뒤 공백을 뗀 값이 비면 보내기를 끄고, 1,000자를 넘으면 안내한다. 검사는 DB가 다시 한다.
export function Composer({ onSend }: { onSend: (body: string) => boolean }) {
  const [text, setText] = useState('');
  const fontSize = useFontSize(16);
  const maxFontScale = useMaxFontScale();
  const parsed = messageBodySchema.safeParse(text);
  const tooLong = !parsed.success && text.trim().length > 0;

  const submit = () => {
    if (onSend(text)) setText('');
  };

  return (
    <View style={{ padding: 12, gap: 6, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.bg }}>
      {tooLong ? (
        <AppText size={14} color={colors.error} accessibilityRole="alert">
          {s.bodyTooLong}
        </AppText>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <TextInput
          maxFontSizeMultiplier={maxFontScale}
          value={text}
          onChangeText={setText}
          multiline
          placeholder={s.inputPlaceholder}
          accessibilityLabel={s.inputLabel}
          style={{
            flex: 1,
            minHeight: 48,
            maxHeight: 160,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 10,
            fontSize,
            color: colors.text,
          }}
        />
        <AppButton label={s.send} accessibilityLabel={s.sendLabel} disabled={!parsed.success} onPress={submit} />
      </View>
    </View>
  );
}

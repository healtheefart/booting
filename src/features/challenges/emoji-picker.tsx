import { useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import { EmojiKeyboard, ko } from 'rn-emoji-keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppText } from '@/components/ui';
import { control, lightColors, radius, space } from '@/src/lib/theme';

import { isAllowedEmoji } from './emoji';
import { emojiFontFamily } from './emoji-font';
import { challengeStrings } from './strings';

// 챌린지 아이콘 고르기(CHL-R14, ADR-0014). rn-emoji-keyboard 기본 데이터를 그대로 쓰고,
// 고른 값이 허용 목록(Emoji 11.0 이하, 피부색 변형 제외)에 있을 때만 받는다. 아이콘은 선택 사항이다.
// 최근 사용 저장은 끈다(기기에 따로 저장하지 않는다).
// 고른 아이콘 미리보기와 선택 목록은 Android 8.1 이하에서 포함한 이모지 글꼴로 그린다.
// 목록(rn-emoji-keyboard)은 글꼴 속성이 없어 `patches/rn-emoji-keyboard+*.patch`(patch-package)로 `emojiFontFamily` 속성을 더했다.
const s = challengeStrings.wizard;

export function EmojiPickerField({
  value,
  onChange,
  label = s.iconLabel,
}: {
  value: string | null;
  onChange: (icon: string | null) => void;
  /** 칸 위 글자. 기본은 챌린지 아이콘("아이콘 (선택)") */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fontFamily = emojiFontFamily(Platform.OS, Platform.Version);

  return (
    <View style={{ gap: space.sm }}>
      <AppText weight="bold">{label}</AppText>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: space.md,
          minHeight: control.buttonHeight,
        }}
      >
        <View
          accessible
          accessibilityLabel={value ? s.iconCurrent(value) : s.iconNone}
          style={{
            minWidth: control.buttonHeight,
            minHeight: control.buttonHeight,
            paddingHorizontal: space.sm,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: lightColors.border,
            backgroundColor: lightColors.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {value ? (
            <AppText size={28} style={fontFamily ? { fontFamily } : undefined}>
              {value}
            </AppText>
          ) : (
            <AppText color={lightColors.textMuted}>{s.iconNone}</AppText>
          )}
        </View>
        <AppButton
          label={value ? s.iconChange : s.iconPick}
          accessibilityLabel={value ? s.iconChangeLabel : s.iconPickLabel}
          variant="secondary"
          onPress={() => {
            setError(null);
            setOpen(true);
          }}
        />
        {value ? (
          <AppButton
            label={s.iconRemove}
            accessibilityLabel={s.iconRemoveLabel}
            variant="secondary"
            onPress={() => onChange(null)}
          />
        ) : null}
      </View>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: lightColors.background }}>
          <View style={{ padding: space.lg, gap: space.sm }}>
            <AppButton
              label={s.iconClose}
              accessibilityLabel={s.iconCloseLabel}
              variant="secondary"
              onPress={() => setOpen(false)}
            />
            {error ? (
              <AppText color={lightColors.danger} accessibilityRole="alert">
                {error}
              </AppText>
            ) : null}
          </View>
          <EmojiKeyboard
            translation={ko}
            enableRecentlyUsed={false}
            emojiFontFamily={fontFamily}
            onEmojiSelected={(e) => {
              if (!isAllowedEmoji(e.emoji)) {
                setError(s.iconInvalid);
                return;
              }
              onChange(e.emoji);
              setOpen(false);
            }}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

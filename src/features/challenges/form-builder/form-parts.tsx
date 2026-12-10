import { Pressable, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { AppText, SwitchRow, useFontSize, useMaxFontScale } from '@/components/ui';
import { control, lightColors, radius, resolveFont, space, touch, typeScale } from '@/src/lib/theme';

// 마법사 공용 조각. 터치 영역은 44pt 이상, 접근성 레이블을 붙인다(core-beliefs 4).

/** 여러 개 중 하나 고르기 버튼(라디오) */
export function Choice({
  label,
  description,
  selected,
  accessibilityLabel,
  onPress,
  disabled,
}: {
  label: string;
  description?: string;
  selected: boolean;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: control.buttonHeight,
        justifyContent: 'center',
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
        // 설명이 있는 고르기 칸은 여러 줄이라 카드 모서리, 한 줄짜리는 알약
        borderRadius: description ? radius.card : radius.pill,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? lightColors.accent : lightColors.border,
        backgroundColor: selected ? lightColors.accentSoft : lightColors.surface,
        opacity: disabled ? 0.5 : 1,
        gap: space.xs,
      }}
    >
      <AppText variant="label" color={selected ? lightColors.accent : lightColors.text}>
        {label}
      </AppText>
      {description ? (
        <AppText variant="caption" color={selected ? lightColors.text : lightColors.textMuted}>
          {description}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/**
 * 작은 동작 버튼(위로·아래로·삭제 등). 눌러도 되는 영역은 44pt 이상.
 * `symbol`은 -, + 같은 기호 하나짜리 버튼이다. 기호가 작아 보이지 않게 글씨 단계 title로 그린다(#246).
 */
export function SmallButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  danger,
  symbol,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
  symbol?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: touch.min,
        minWidth: touch.min,
        paddingHorizontal: space.md,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: danger ? lightColors.danger : lightColors.border,
        backgroundColor: lightColors.surface,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <AppText variant={symbol ? 'title' : 'label'} color={danger ? lightColors.danger : lightColors.accent}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function LabeledInput({
  label,
  accessibilityLabel,
  hint,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  maxLength,
}: {
  label?: string;
  accessibilityLabel: string;
  hint?: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
}) {
  // 큰 글씨 모드면 입력 글자도 키운다(AUTH-R6).
  const fontSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale();
  return (
    <View style={{ gap: space.xs }}>
      {label ? <AppText variant="label">{label}</AppText> : null}
      <TextInput
        maxFontSizeMultiplier={maxFontScale}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={hint}
        keyboardType={keyboardType}
        maxLength={maxLength}
        autoCorrect={false}
        placeholderTextColor={lightColors.textMuted}
        style={{
          minHeight: control.buttonHeight,
          borderWidth: 1,
          borderColor: lightColors.border,
          borderRadius: radius.pill,
          paddingHorizontal: space.lg,
          backgroundColor: lightColors.surface,
          fontSize,
          ...resolveFont('400'),
          color: lightColors.text,
        }}
      />
      {hint ? (
        <AppText variant="caption" color={lightColors.textMuted}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/** 마법사의 켜고 끄기 행. 행 전체를 누를 수 있는 공용 SwitchRow를 쓴다(#246). */
export function ToggleRow({
  label,
  hint,
  accessibilityLabel,
  value,
  onValueChange,
}: {
  label: string;
  hint?: string;
  accessibilityLabel: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <SwitchRow
      label={label}
      hint={hint}
      accessibilityLabel={accessibilityLabel}
      value={value}
      onValueChange={onValueChange}
    />
  );
}

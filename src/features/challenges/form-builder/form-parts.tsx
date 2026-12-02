import { Pressable, Switch, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { control, lightColors, radius, space, touch, typeScale } from '@/src/lib/theme';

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
        borderRadius: radius.md,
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

/** 작은 동작 버튼(위로·아래로·삭제 등). 눌러도 되는 영역은 44pt 이상 */
export function SmallButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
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
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: danger ? lightColors.danger : lightColors.border,
        backgroundColor: lightColors.surface,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <AppText variant="label" color={danger ? lightColors.danger : lightColors.accent}>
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
          borderRadius: radius.md,
          paddingHorizontal: space.lg,
          backgroundColor: lightColors.surface,
          fontSize,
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
    <View style={{ minHeight: control.buttonHeight, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ flex: 1 }}>
        <AppText variant="label">{label}</AppText>
        {hint ? (
          <AppText variant="caption" color={lightColors.textMuted}>
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch accessibilityLabel={accessibilityLabel} value={value} onValueChange={onValueChange} />
    </View>
  );
}

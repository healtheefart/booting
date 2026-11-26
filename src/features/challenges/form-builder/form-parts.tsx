import { Pressable, Switch, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';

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
        minHeight: 56,
        justifyContent: 'center',
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 12,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.primary : colors.border,
        opacity: disabled ? 0.5 : 1,
        gap: 2,
      }}
    >
      <AppText weight="bold" color={selected ? colors.primary : colors.text}>
        {label}
      </AppText>
      {description ? (
        <AppText size={14} color={colors.muted}>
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
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 10,
        borderWidth: 1,
        borderColor: danger ? colors.error : colors.border,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <AppText size={15} weight="bold" color={danger ? colors.error : colors.primary}>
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
  const fontSize = useFontSize(18);
  const maxFontScale = useMaxFontScale();
  return (
    <View style={{ gap: 6 }}>
      {label ? <AppText weight="bold">{label}</AppText> : null}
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
        style={{
          minHeight: 56,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 12,
          paddingHorizontal: 16,
          fontSize,
          color: colors.text,
        }}
      />
      {hint ? (
        <AppText size={14} color={colors.muted}>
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
    <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <AppText weight="bold">{label}</AppText>
        {hint ? (
          <AppText size={14} color={colors.muted}>
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch accessibilityLabel={accessibilityLabel} value={value} onValueChange={onValueChange} />
    </View>
  );
}

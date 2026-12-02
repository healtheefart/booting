import { createContext, useContext, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { scaledTextStyle } from '@/src/lib/font-scale';
import { control, lightColors, radius, space, textVariantStyle, touch, type TextVariant } from '@/src/lib/theme';

// 공용 화면 조각. 글씨 크기는 큰 글씨 모드(AUTH-R6) 배율을 곱한다. 터치 영역은 44pt 이상(core-beliefs 4).
// 값은 src/lib/theme 토큰에서 온다(ADR-0031). 기존 export 이름과 키는 사용처를 깨지 않게 그대로 둔다.

export const colors = {
  bg: lightColors.background,
  text: lightColors.text,
  muted: lightColors.textMuted,
  primary: lightColors.accent,
  onPrimary: lightColors.onAccent,
  border: lightColors.border,
  error: lightColors.danger,
  kakao: lightColors.kakao,
  kakaoText: lightColors.kakaoText,
};

const TextScaleContext = createContext(1);

export function TextScaleProvider({ scale, children }: { scale: number; children: ReactNode }) {
  return <TextScaleContext.Provider value={scale}>{children}</TextScaleContext.Provider>;
}

export const useTextScale = () => useContext(TextScaleContext);

/** 큰 글씨 모드 배율을 곱한 글씨 크기. AppText를 쓰지 않는 곳(입력창, 탭 라벨)에 쓴다(AUTH-R6). */
export const useFontSize = (size: number) => scaledTextStyle(size, useTextScale()).fontSize;

/** OS 글씨 배율과 곱해 최종 2.0배를 넘지 않게 하는 상한. 입력창에 쓴다(SOC-R8). */
export const useMaxFontScale = () => scaledTextStyle(1, useTextScale()).maxFontSizeMultiplier;

/**
 * 글씨. `variant`(글씨 단계)를 주면 그 크기·줄 높이·굵기를 쓰고, 명시한 `weight`가 있으면 굵기는 그것이 이긴다.
 * `variant`가 없으면 예전처럼 `size`·`weight`(줄 높이 = 크기 × 1.4)로 그린다.
 */
export function AppText({
  variant,
  size = 16,
  weight,
  color = colors.text,
  style,
  ...rest
}: TextProps & { variant?: TextVariant; size?: number; weight?: 'normal' | 'bold'; color?: string }) {
  const scale = useTextScale();
  const base = variant
    ? textVariantStyle(variant, scale)
    : (() => {
        const scaled = scaledTextStyle(size, scale);
        return { ...scaled, lineHeight: scaled.fontSize * 1.4, fontWeight: 'normal' };
      })();
  const fontWeight = (weight ?? base.fontWeight) as TextStyle['fontWeight'];
  return (
    <Text
      {...rest}
      // OS 글씨 배율과 곱해 최종 2.0배를 넘게 하지 못하도록 호출자 값으로 덮어쓰지 않는다(SOC-R8).
      maxFontSizeMultiplier={base.maxFontSizeMultiplier}
      style={[{ fontSize: base.fontSize, lineHeight: base.lineHeight, fontWeight, color }, style]}
    />
  );
}

export function AppButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  background = colors.primary,
  textColor = colors.onPrimary,
  borderColor,
  style,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  background?: string;
  textColor?: string;
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: background, borderColor: borderColor ?? background, opacity: disabled ? 0.5 : 1 },
        style,
      ]}
    >
      <AppText weight="bold" color={textColor}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** 사진이 없을 때 닉네임 첫 글자로 보여 주는 기본 아바타(AUTH-R5) */
export function InitialAvatar({ name, label, size = 72 }: { name: string; label: string; size?: number }) {
  const initial = [...name.trim()][0] ?? '?';
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <AppText size={size / 2.4} weight="bold" color={colors.onPrimary}>
        {initial}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: control.buttonHeight,
    minWidth: touch.min,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  avatar: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});

import { createContext, useContext, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { scaledTextStyle } from '@/src/lib/font-scale';

// 공용 화면 조각. 글씨 크기는 큰 글씨 모드(AUTH-R6) 배율을 곱한다. 터치 영역은 44pt 이상(core-beliefs 4).

export const colors = {
  bg: '#FFFFFF',
  text: '#1F2933',
  muted: '#52606D',
  primary: '#2F6FED',
  onPrimary: '#FFFFFF',
  border: '#CBD2D9',
  error: '#B42318',
  kakao: '#FEE500',
  kakaoText: '#191919',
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

export function AppText({
  size = 16,
  weight = 'normal',
  color = colors.text,
  style,
  ...rest
}: TextProps & { size?: number; weight?: 'normal' | 'bold'; color?: string }) {
  const scale = useTextScale();
  const { fontSize, maxFontSizeMultiplier } = scaledTextStyle(size, scale);
  return (
    <Text
      {...rest}
      // OS 글씨 배율과 곱해 최종 2.0배를 넘게 하지 못하도록 호출자 값으로 덮어쓰지 않는다(SOC-R8).
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[{ fontSize, lineHeight: fontSize * 1.4, fontWeight: weight, color }, style]}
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
    minHeight: 56,
    minWidth: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  avatar: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});

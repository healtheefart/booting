import { Children, createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { scaledTextStyle } from '@/src/lib/font-scale';
import { keepHangulWords } from '@/src/lib/line-break';
import {
  control,
  lightColors,
  radius,
  resolveFont,
  space,
  textVariantStyle,
  touch,
  typeScale,
  type TextVariant,
} from '@/src/lib/theme';

// 공용 화면 조각. 글씨 크기는 큰 글씨 모드(AUTH-R6) 배율을 곱한다. 터치 영역은 44pt 이상(core-beliefs 4).
// 값은 src/lib/theme 토큰에서 온다(ADR-0031). 기존 export 이름과 키는 사용처를 깨지 않게 그대로 둔다.
// 문구는 모두 부르는 쪽이 넘긴다. 여기에는 화면 문장을 두지 않는다.

// 옛 키는 ADR-0041 새 색 값에서 채운다.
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

// OS "동작 줄이기" 값을 앱 전체가 하나로 나눠 쓴다. 컴포넌트마다 OS에 묻고 구독하지 않고,
// 새로 뜨는 화면 조각도 이미 아는 값으로 시작해 잠깐 움직였다 멈추는 일이 없다.
let reduceMotionValue = false;
let reduceMotionStarted = false;
const reduceMotionListeners = new Set<() => void>();

function setReduceMotionValue(v: boolean) {
  if (v === reduceMotionValue) return;
  reduceMotionValue = v;
  reduceMotionListeners.forEach((l) => l());
}

function subscribeReduceMotion(listener: () => void) {
  if (!reduceMotionStarted) {
    reduceMotionStarted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotionValue)
      .catch(() => undefined);
    AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotionValue);
  }
  reduceMotionListeners.add(listener);
  return () => {
    reduceMotionListeners.delete(listener);
  };
}

const getReduceMotion = () => reduceMotionValue;

/** OS "동작 줄이기" 설정. 켜져 있으면 눌림 축소·페이드·깜빡임 같은 움직임을 끈다. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribeReduceMotion, getReduceMotion, getReduceMotion);
}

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
  children,
  accessibilityLabel,
  ...rest
}: TextProps & { variant?: TextVariant; size?: number; weight?: 'normal' | 'bold'; color?: string }) {
  const scale = useTextScale();
  const base = variant
    ? textVariantStyle(variant, scale)
    : (() => {
        const scaled = scaledTextStyle(size, scale);
        return { ...scaled, lineHeight: scaled.fontSize * 1.4, ...resolveFont('normal') };
      })();
  // 굵기는 브랜드 글꼴 이름으로 정한다(Android는 굵기마다 글꼴 이름이 다름). weight를 주면 그것이 이긴다.
  const font = weight ? resolveFont(weight) : { fontFamily: base.fontFamily, fontWeight: base.fontWeight };
  // 한글 문장이 단어 중간에서 줄이 바뀌지 않게 한다(#245). iOS는 OS 옵션, Android는 단어 안 줄바꿈 금지 문자.
  const android = Platform.OS === 'android';
  const shown = android ? Children.map(children, (c) => (typeof c === 'string' ? keepHangulWords(c) : c)) : children;
  return (
    <Text
      lineBreakStrategyIOS="hangul-word"
      {...rest}
      // 화면 읽기는 줄바꿈 금지 문자가 없는 원래 글을 읽게 한다.
      accessibilityLabel={accessibilityLabel ?? (android && typeof children === 'string' ? children : undefined)}
      // OS 글씨 배율과 곱해 최종 2.0배를 넘게 하지 못하도록 호출자 값으로 덮어쓰지 않는다(SOC-R8).
      maxFontSizeMultiplier={base.maxFontSizeMultiplier}
      style={[{ fontSize: base.fontSize, lineHeight: base.lineHeight, ...font, color }, style]}
    >
      {shown}
    </Text>
  );
}

/** 눌림 반응: 누르는 동안 살짝 줄어들고(동작 줄이기면 줄지 않음) pressed 상태를 돌려준다. */
function usePressFeedback(disabled?: boolean) {
  const reduceMotion = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const [pressed, setPressed] = useState(false);
  // 화면이 사라질 때 진행 중인 눌림 애니메이션을 멈춘다.
  useEffect(() => () => scale.stopAnimation(), [scale]);
  const animateTo = (to: number) => {
    if (reduceMotion) {
      scale.setValue(1);
      return;
    }
    Animated.timing(scale, { toValue: to, duration: 90, useNativeDriver: true }).start();
  };
  return {
    pressed: pressed && !disabled,
    transform: [{ scale }],
    onPressIn: () => {
      setPressed(true);
      animateTo(0.97);
    },
    onPressOut: () => {
      setPressed(false);
      animateTo(1);
    },
  };
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

// 버튼 종류별 색. 글자·바탕 조합은 textPairs에 있는 것만 쓴다(ghost는 바탕이 비어 background·surface 위에 놓인다).
const buttonColors: Record<ButtonVariant, { background: string; text: string; border: string }> = {
  primary: { background: lightColors.accent, text: lightColors.onAccent, border: lightColors.accent },
  secondary: { background: lightColors.surface, text: lightColors.accent, border: lightColors.border },
  danger: { background: lightColors.danger, text: lightColors.onDanger, border: lightColors.danger },
  ghost: { background: 'transparent', text: lightColors.accent, border: 'transparent' },
};

/**
 * 버튼. `variant`로 색을, `size="large"`로 촬영 버튼만큼 큰 버튼을 고른다.
 * 예전 `background`·`textColor`·`borderColor`는 화면을 옮길 때까지 남겨 두고, 주면 variant 색보다 우선한다.
 */
export function AppButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  variant = 'primary',
  icon,
  size = 'regular',
  background,
  textColor,
  borderColor,
  style,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: ButtonVariant;
  icon?: IconName;
  size?: 'regular' | 'large';
  background?: string;
  textColor?: string;
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const feedback = usePressFeedback(disabled);
  const base = buttonColors[variant];
  const bg = background ?? base.background;
  const fg = textColor ?? base.text;
  // 예전처럼 바탕만 준 경우 테두리는 바탕색을 따른다.
  const border = borderColor ?? background ?? base.border;
  const large = size === 'large';
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={feedback.onPressIn}
      onPressOut={feedback.onPressOut}
      style={[
        styles.button,
        large && styles.buttonLarge,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: disabled ? 0.5 : feedback.pressed ? 0.85 : 1,
          transform: feedback.transform,
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} color={fg} size={large ? control.iconSize + space.sm : control.iconSize} /> : null}
      <AppText variant={large ? 'heading' : 'label'} weight="bold" color={fg} style={styles.buttonLabel}>
        {label}
      </AppText>
    </AnimatedPressable>
  );
}

/**
 * 글자 입력창. 위에 `label`을 보이고, 입력창의 접근성 레이블 기본값도 `label`이다.
 * `error`가 있으면 아래에 오류 색 글자로 보인다. 글씨는 큰 글씨 배율과 OS 배율 상한(SOC-R8)을 따른다.
 */
export function AppTextInput({
  label,
  error,
  style,
  accessibilityLabel,
  onFocus,
  onBlur,
  ...rest
}: TextInputProps & { label: string; error?: string }) {
  const fontSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? lightColors.danger : focused ? lightColors.accent : lightColors.border;
  return (
    <View style={styles.field}>
      {/* 입력창이 같은 레이블을 읽으므로 위 글자는 화면 낭독기에서 한 번만 읽히게 숨긴다 */}
      <AppText variant="label" importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </AppText>
      <TextInput
        placeholderTextColor={lightColors.textMuted}
        accessibilityLabel={accessibilityLabel ?? label}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        maxFontSizeMultiplier={maxFontScale}
        style={[styles.input, { fontSize, borderColor, ...resolveFont('400') }, style]}
      />
      {error ? (
        // 오류가 새로 생기면 화면 낭독기가 한 번 읽는다(입력창 힌트로 겹쳐 읽히지 않게 여기서만).
        <AppText variant="caption" color={lightColors.danger} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * 목록 한 줄. `onPress`가 있으면 버튼으로 읽히고 눌림 반응이 있다. 높이는 터치 최소 이상.
 * 행 전체가 접근성 요소 하나(`accessibilityLabel`)로 읽히므로 `leading`·`trailing`에는 장식(아바타, 아이콘, 숫자)만 둔다.
 * 따로 누르는 버튼을 넣으면 화면 낭독기가 그 버튼에 닿지 못한다. 그런 행은 ListRow 대신 따로 짠다.
 */
export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  accessibilityLabel,
  style,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}) {
  const feedback = usePressFeedback();
  const content = (
    <>
      {leading ? <View style={styles.rowSide}>{leading}</View> : null}
      <View style={styles.rowBody}>
        <AppText variant="body" numberOfLines={2}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color={lightColors.textMuted} numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing ? <View style={styles.rowSide}>{trailing}</View> : null}
    </>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel} style={[styles.row, style]}>
        {content}
      </View>
    );
  }
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onPressIn={feedback.onPressIn}
      onPressOut={feedback.onPressOut}
      style={[
        styles.row,
        { transform: feedback.transform },
        feedback.pressed && { backgroundColor: lightColors.surfaceMuted },
        style,
      ]}
    >
      {content}
    </AnimatedPressable>
  );
}

/**
 * 켜고 끄는 설정 한 줄. 스위치만이 아니라 행 전체가 누르는 칸이다(높이 56, 44pt 이상, #246).
 * 화면 낭독기는 행 하나를 스위치로 읽고, 안의 Switch는 따로 읽지 않는다.
 */
export function SwitchRow({
  label,
  hint,
  accessibilityLabel,
  value,
  disabled,
  onValueChange,
  style,
}: {
  label: string;
  hint?: string;
  accessibilityLabel: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (v: boolean) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={[styles.switchRow, style]}
    >
      <View style={styles.switchLabel}>
        <AppText variant="label">{label}</AppText>
        {hint ? (
          <AppText variant="caption" color={lightColors.textMuted}>
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        value={value}
        disabled={disabled}
        trackColor={{ false: lightColors.track, true: lightColors.accent }}
        onValueChange={onValueChange}
      />
    </Pressable>
  );
}

/** 사진이 없을 때 닉네임 첫 글자로 보여 주는 기본 아바타(AUTH-R5). accentSoft 바탕에 accent 글자. */
export function InitialAvatar({ name, label, size = 72 }: { name: string; label: string; size?: number }) {
  const initial = [...name.trim()][0] ?? '?';
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <AppText size={size / 2.4} weight="bold" color={lightColors.accent}>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  buttonLarge: { minHeight: control.recordButton, borderRadius: radius.lg, paddingHorizontal: space.xl },
  buttonLabel: { textAlign: 'center', flexShrink: 1 },
  field: { gap: space.xs },
  input: {
    minHeight: control.buttonHeight,
    borderWidth: 1,
    borderRadius: radius.md,
    backgroundColor: lightColors.surface,
    color: lightColors.text,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  row: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.screen,
    paddingVertical: space.md,
  },
  rowSide: { alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: space.xs },
  switchRow: { minHeight: control.buttonHeight, flexDirection: 'row', alignItems: 'center', gap: space.md },
  switchLabel: { flex: 1 },
  avatar: { backgroundColor: lightColors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});

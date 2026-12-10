import { Children, createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { AnimatedPressable, PressScale, usePressFeedback, useReduceMotion } from '@/components/motion';
import { isCompactText, scaledTextStyle } from '@/src/lib/font-scale';
import { keepHangulWords } from '@/src/lib/line-break';
import {
  control,
  lightColors,
  motion,
  motionDuration,
  radius,
  resolveFont,
  shadow,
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

/** 앱 배율 × OS 배율(상한 2.0)이 1.5 이상이라 좁은 자리의 안내를 짧게 보일지(#307). */
export const useCompactText = () => isCompactText(useTextScale(), useWindowDimensions().fontScale);

/** OS "동작 줄이기" 설정. 상태는 `components/motion.tsx`에 있고 예전 import 경로를 위해 여기서도 내보낸다. */
export { useReduceMotion };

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
  const base = buttonColors[variant];
  const bg = background ?? base.background;
  const fg = textColor ?? base.text;
  // 예전처럼 바탕만 준 경우 테두리는 바탕색을 따른다.
  const border = borderColor ?? background ?? base.border;
  const large = size === 'large';
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        large && styles.buttonLarge,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.5 : 1 },
        style,
      ]}
      pressedStyle={styles.pressed}
    >
      {icon ? <Icon name={icon} color={fg} size={large ? control.iconSize + space.sm : control.iconSize} /> : null}
      <AppText variant={large ? 'heading' : 'label'} weight="bold" color={fg} style={styles.buttonLabel}>
        {label}
      </AppText>
    </PressScale>
  );
}

export type CircleButtonTone = 'surface' | 'accent';

// 동그라미 버튼 색. 글자·바탕 조합은 textPairs에 있는 것만 쓴다.
const circleColors: Record<CircleButtonTone, { background: string; icon: string }> = {
  surface: { background: lightColors.surface, icon: lightColors.accent },
  accent: { background: lightColors.accent, icon: lightColors.onAccent },
};

/** 44pt 동그라미 아이콘 버튼. 보이는 글자가 없으므로 접근성 레이블을 꼭 받는다. */
export function CircleButton({
  icon,
  accessibilityLabel,
  onPress,
  tone = 'surface',
  disabled,
}: {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  tone?: CircleButtonTone;
  disabled?: boolean;
}) {
  const c = circleColors[tone];
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={space.xs}
      style={[styles.circle, { backgroundColor: c.background, opacity: disabled ? 0.5 : 1 }]}
      pressedStyle={styles.pressed}
    >
      <Icon name={icon} color={c.icon} />
    </PressScale>
  );
}

/**
 * 카드(surface 면, radius.card). `onPress`가 있으면 카드 전체가 버튼으로 읽히고 눌림 반응이 있다.
 * 누르는 카드 안에는 따로 누르는 버튼을 두지 않는다(화면 낭독기가 닿지 못함).
 */
export function Card({
  children,
  onPress,
  accessibilityLabel,
  style,
}: {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.card, style]}
      pressedStyle={styles.cardPressed}
    >
      {children}
    </PressScale>
  );
}

export type TintTone = 'blue' | 'coral' | 'sun';

const tintColors: Record<TintTone, string> = {
  blue: lightColors.tintBlue,
  coral: lightColors.tintCoral,
  sun: lightColors.tintSun,
};

/** 옅은 색 큰 면(radius.panel, 안쪽 24). 위 글자는 text·textMuted만 쓴다(textPairs). */
export function TintPanel({
  tone,
  children,
  style,
}: {
  tone: TintTone;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.panel, { backgroundColor: tintColors[tone] }, style]}>{children}</View>;
}

/**
 * 화면 머리. `left`·`right`에는 뒤로 버튼·동그라미 버튼을 둔다. `large`면 제목을 display 크기로,
 * 아니면 title 크기로 보인다. 제목은 화면 낭독기에서 머리글로 읽힌다.
 */
export function ScreenHeader({
  title,
  large,
  left,
  right,
}: {
  title?: string;
  large?: boolean;
  left?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      {left || right ? (
        <View style={styles.headerBar}>
          <View style={styles.headerSide}>{left}</View>
          {!large && title ? (
            <AppText variant="heading" accessibilityRole="header" numberOfLines={1} style={styles.headerInlineTitle}>
              {title}
            </AppText>
          ) : null}
          <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
        </View>
      ) : null}
      {title && (large || !(left || right)) ? (
        <AppText variant={large ? 'display' : 'title'} accessibilityRole="header">
          {title}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * 구간 고르기. 고른 칸 표시가 옆으로 미끄러진다(동작 줄이기면 바로 옮겨 간다).
 * 칸마다 탭 역할과 선택 상태로 읽힌다.
 */
export function SegmentedControl({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
  accessibilityLabel: string;
}) {
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  const count = Math.max(1, options.length);
  // 고른 값이 목록에 없으면 고른 칸 표시를 그리지 않는다(선택 상태와 어긋나지 않게).
  const index = options.findIndex((o) => o.key === value);
  const segment = width > 0 ? (width - SEGMENT_PADDING * 2) / count : 0;
  // 처음 너비를 잡을 때는 미끄러지지 않고 고른 칸에 바로 놓는다.
  const placed = useRef(false);
  useEffect(() => {
    if (segment <= 0 || index < 0) return;
    const to = index * segment;
    if (reduceMotion || !placed.current) {
      placed.current = true;
      offset.setValue(to);
      return;
    }
    const anim = Animated.timing(offset, {
      toValue: to,
      duration: motionDuration(motion.pressMs, reduceMotion),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [offset, index, segment, reduceMotion]);
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={styles.segmented}
    >
      {segment > 0 && index >= 0 ? (
        <Animated.View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.segmentThumb, { width: segment, transform: [{ translateX: offset }] }]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(o.key)}
            style={styles.segment}
          >
            <AppText
              variant="label"
              weight="bold"
              color={selected ? lightColors.text : lightColors.textMuted}
              numberOfLines={1}
            >
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const SEGMENT_PADDING = space.xs;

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
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  buttonLarge: { minHeight: control.recordButton, paddingHorizontal: space.xl },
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
  circle: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  card: {
    backgroundColor: lightColors.surface,
    borderRadius: radius.card,
    padding: space.lg + space.xs,
    ...shadow.card,
  },
  pressed: { opacity: 0.85 },
  cardPressed: { backgroundColor: lightColors.surfaceMuted },
  panel: { borderRadius: radius.panel, padding: space.xl },
  header: { paddingHorizontal: space.screen, paddingTop: space.sm, paddingBottom: space.md, gap: space.sm },
  headerBar: { minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  // 양옆 칸 폭을 같게 해 가운데 제목이 한쪽으로 쏠리지 않게 한다.
  headerSide: { flex: 1, minWidth: touch.min, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headerRight: { justifyContent: 'flex-end' },
  headerInlineTitle: { flexShrink: 1, textAlign: 'center' },
  segmented: {
    flexDirection: 'row',
    padding: SEGMENT_PADDING,
    borderRadius: radius.pill,
    backgroundColor: lightColors.surfaceMuted,
  },
  segmentThumb: {
    position: 'absolute',
    top: SEGMENT_PADDING,
    bottom: SEGMENT_PADDING,
    left: SEGMENT_PADDING,
    borderRadius: radius.pill,
    backgroundColor: lightColors.surface,
    ...shadow.card,
  },
  segment: {
    flex: 1,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
});

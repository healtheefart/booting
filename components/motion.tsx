import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { motion, motionDuration } from '@/src/lib/theme';

// 움직임 조각(ADR-0041): 눌림 축소, 아래에서 올라오며 나타남. OS '동작 줄이기'가 켜져 있으면 움직이지 않는다.
// 문구는 두지 않는다. 접근성 레이블·역할은 부르는 쪽이 넘긴다.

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

/** 눌림 반응: 누르는 동안 살짝 줄어들고(동작 줄이기면 줄지 않음) pressed 상태를 돌려준다. */
export function usePressFeedback(disabled?: boolean) {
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
    Animated.timing(scale, { toValue: to, duration: motion.pressMs / 2, useNativeDriver: true }).start();
  };
  return {
    pressed: pressed && !disabled,
    transform: [{ scale }],
    onPressIn: () => {
      setPressed(true);
      animateTo(motion.pressScale);
    },
    onPressOut: () => {
      setPressed(false);
      animateTo(1);
    },
  };
}

export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * 누르는 동안 살짝 줄어드는 누름 칸. Pressable 속성(onPress, 접근성 레이블·역할 등)을 그대로 받는다.
 * 누르는 동안 더할 모양은 `pressedStyle`로, 눌린 상태는 `children`에 함수로 넘겨 받을 수 있다.
 * `style`은 값으로만 받는다(부르는 쪽 테스트가 높이·모양을 바로 읽을 수 있게).
 */
export function PressScale({
  children,
  disabled,
  style,
  pressedStyle,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
}) {
  const feedback = usePressFeedback(disabled ?? undefined);
  const state = { pressed: feedback.pressed };
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        feedback.onPressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        feedback.onPressOut();
        onPressOut?.(e);
      }}
      style={[style, state.pressed && pressedStyle, { transform: feedback.transform }]}
    >
      {typeof children === 'function' ? children(state) : children}
    </AnimatedPressable>
  );
}

/**
 * 아래에서 살짝 올라오며 나타남. 목록에서는 `index`를 넘기면 `index × motion.staggerMs`만큼 늦게 시작한다.
 * 동작 줄이기면 처음부터 제자리에 보인다.
 */
export function FadeInUp({
  index = 0,
  children,
  style,
}: {
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: motionDuration(motion.appearMs, reduceMotion),
      delay: Math.max(0, index) * motion.staggerMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [progress, reduceMotion, index]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [motion.appearOffset, 0] });
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

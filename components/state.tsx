import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View } from 'react-native';
import { AppButton, AppText, useReduceMotion } from '@/components/ui';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

// 목록·상세 화면 공용: 불러오는 중, 불러오기 실패(다시 시도), 빈 목록 안내, 목록 뼈대 로딩. 문구는 부르는 쪽이 넘긴다.

export function LoadingView({ label }: { label: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={lightColors.accent} accessibilityLabel={label} />
    </View>
  );
}

export function MessageView({
  title,
  body,
  actionLabel,
  actionA11y,
  onAction,
}: {
  title: string;
  body?: string;
  actionLabel?: string;
  actionA11y?: string;
  onAction?: () => void;
}) {
  return (
    <View style={[styles.center, styles.message]}>
      <AppText variant="heading" style={styles.centerText}>
        {title}
      </AppText>
      {body ? (
        <AppText variant="body" color={lightColors.textMuted} style={styles.centerText}>
          {body}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <AppButton
          label={actionLabel}
          accessibilityLabel={actionA11y ?? actionLabel}
          onPress={onAction}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

/**
 * 목록용 뼈대 로딩. 줄 모양 회색 칸을 `rows`개 보이고 천천히 깜빡인다(동작 줄이기면 멈춘다).
 * 화면 낭독기에는 칸 하나하나가 아니라 `label` 한 번과 바쁨 상태로 읽힌다.
 */
export function SkeletonList({ rows, label }: { rows: number; label: string }) {
  const reduceMotion = useReduceMotion();
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);
  const count = Math.max(0, Math.floor(rows));
  return (
    <View accessible accessibilityLabel={label} accessibilityState={{ busy: true }} style={styles.skeleton}>
      <Animated.View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{ opacity: pulse, gap: space.md }}
      >
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={styles.skeletonRow}>
            <View style={styles.skeletonDot} />
            <View style={styles.skeletonLines}>
              <View style={[styles.skeletonLine, { width: '70%' }]} />
              <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
            </View>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  message: { gap: space.md },
  centerText: { textAlign: 'center' },
  action: { marginTop: space.sm, alignSelf: 'stretch' },
  skeleton: { paddingHorizontal: space.screen, paddingVertical: space.lg },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch.min },
  skeletonDot: { width: touch.min, height: touch.min, borderRadius: radius.pill, backgroundColor: lightColors.track },
  skeletonLines: { flex: 1, gap: space.sm },
  skeletonLine: { height: space.md, borderRadius: radius.pill, backgroundColor: lightColors.track },
  skeletonLineShort: { width: '40%' },
});

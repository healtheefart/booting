import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppButton, AppText } from '@/components/ui';
import { IconTitle } from '@/src/features/challenges';
import { lightColors, radius, shadow, space, touch } from '@/src/lib/theme';

import type { CardView } from './card-view';
import { screenStrings } from './strings';

// 챌린지 카드(CTAB-R3, R4, R5, R8). 카드 몸통을 누르면 상세, [기록하기]를 누르면 촬영 모달.
// 기록 불가(시작 전·제한 중)이면 버튼을 끄고 이유를 보여 준다.
// 쌓인 양 막대를 진행률 숫자보다 먼저 보이고(디자인 중심 1), 기록 버튼을 카드에서 가장 크게 둔다(디자인 중심 2).
// "올리는 중"은 버튼 위 흐름에 놓아 다음 기록 버튼을 가리지 않는다.
// 훅을 쓰지 않는다(테스트가 함수를 직접 불러 요소 트리를 본다).
export function ChallengeCard({
  view,
  onOpen,
  onRecord,
}: {
  view: CardView;
  onOpen: () => void;
  onRecord: () => void;
}) {
  const s = screenStrings;
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.openLabel(view.title, view.groupName)}
        onPress={onOpen}
        style={styles.body}
      >
        <View style={styles.titleRow}>
          <View style={styles.titleText}>
            <AppText variant="heading">
              <IconTitle icon={view.icon} title={view.title} />
            </AppText>
            <AppText variant="caption" color={lightColors.textMuted}>
              {view.groupName}
            </AppText>
          </View>
          <Icon name="forward" color={lightColors.textMuted} />
        </View>
        {/* 쌓인 양 막대. 장식이라 화면 낭독기에서 숨기고, 바로 아래 진행률 문구가 읽힌다. */}
        <View
          testID="fill-bar"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={styles.track}
        >
          <View testID="fill-bar-value" style={[styles.fill, { width: `${Math.round(view.fill * 100)}%` }]} />
        </View>
        <View style={styles.meta}>
          <AppText variant="label">{view.progress}</AppText>
          <AppText variant="caption" color={lightColors.textMuted}>
            {view.start ?? view.today}
          </AppText>
        </View>
      </Pressable>
      {view.uploadLabel ? (
        <View style={styles.upload}>
          <Icon name="upload" color={lightColors.accent} />
          <AppText variant="label" color={lightColors.accent} accessibilityLiveRegion="polite" style={styles.flex}>
            {view.uploadLabel}
          </AppText>
        </View>
      ) : null}
      <AppButton
        label={s.record}
        accessibilityLabel={s.recordLabel(view.title)}
        variant="primary"
        icon="record"
        disabled={!view.button.enabled}
        onPress={onRecord}
      />
      {view.button.reason ? (
        <AppText variant="caption" color={lightColors.textMuted}>
          {view.button.reason}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: lightColors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
    ...shadow.card,
  },
  body: { minHeight: touch.min, gap: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  titleText: { flex: 1, gap: space.xs },
  meta: { gap: space.xs },
  track: { height: space.sm, borderRadius: radius.pill, backgroundColor: lightColors.track, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: lightColors.fill },
  upload: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.min },
  flex: { flex: 1 },
});

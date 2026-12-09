import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FillBar } from '@/components/fill-bar';
import { Icon } from '@/components/icon';
import { AppButton, AppText, Card } from '@/components/ui';
import { ChallengeIconBadge } from '@/src/features/challenges';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

import type { CardView } from './card-view';
import { screenStrings } from './strings';

// 챌린지 카드(CTAB-R3, R4, R5, R8, R10). 카드 몸통을 누르면 상세, [기록하기]를 누르면 촬영 모달.
// 기록 불가(시작 전·제한 중)이면 버튼을 끄고 이유를 보여 준다.
// 쌓인 양 막대를 진행률 숫자보다 먼저 보이고(디자인 중심 1), 기록 버튼을 카드에서 가장 크게 둔다(디자인 중심 2).
// "올리는 중"은 버튼 위 흐름에 놓아 다음 기록 버튼을 가리지 않는다.
// 겉 틀(Card·TintPanel)은 누르지 않는다: 누르는 틀 안의 버튼에는 화면 낭독기가 닿지 못하므로 두 누름 칸을 나란히 둔다.
// `featured`면 맨 위 옅은 파랑 면(TintPanel) 안에 놓이므로 바탕 없이 그리고 제목·버튼을 크게 한다.
// 훅을 쓰지 않는다(테스트가 함수를 직접 불러 요소 트리를 본다).
export function ChallengeCard({
  view,
  onOpen,
  onRecord,
  featured,
}: {
  view: CardView;
  onOpen: () => void;
  onRecord: () => void;
  featured?: boolean;
}) {
  const s = screenStrings;
  // 옅은 파랑 면 위에서는 textPairs에 있는 text 색을 쓴다(accent·tintBlue 조합은 목록에 없음).
  const uploadColor = featured ? lightColors.text : lightColors.accent;
  const content: ReactNode = (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.openLabel(view.title, view.groupName)}
        onPress={onOpen}
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}
      >
        <View style={styles.titleRow}>
          <ChallengeIconBadge icon={view.icon} onTint={featured} />
          <View style={styles.titleText}>
            <AppText variant={featured ? 'title' : 'heading'}>{view.title}</AppText>
            <AppText variant="caption" color={lightColors.textMuted}>
              {view.groupName}
            </AppText>
          </View>
          <Icon name="forward" color={lightColors.textMuted} />
        </View>
        <View style={styles.chipRow}>
          <View style={styles.chip}>
            <AppText variant="caption" color={lightColors.textMuted}>
              {view.typeName}
            </AppText>
          </View>
        </View>
        {/* 쌓인 양 막대. 장식이라 화면 낭독기에서 숨기고, 바로 아래 진행률 문구가 읽힌다. */}
        <FillBar testID="fill-bar" ratio={view.fill} />
        <View style={styles.meta}>
          <AppText variant={featured ? 'heading' : 'label'}>{view.progress}</AppText>
          <AppText variant="caption" color={lightColors.textMuted}>
            {view.start ?? view.today}
          </AppText>
        </View>
      </Pressable>
      {view.uploadLabel ? (
        <View style={styles.upload}>
          <Icon name="upload" color={uploadColor} />
          <AppText variant="label" color={uploadColor} accessibilityLiveRegion="polite" style={styles.flex}>
            {view.uploadLabel}
          </AppText>
        </View>
      ) : null}
      <AppButton
        label={s.record}
        accessibilityLabel={s.recordLabel(view.title)}
        variant="primary"
        icon="record"
        size={featured ? 'large' : 'regular'}
        disabled={!view.button.enabled}
        onPress={onRecord}
      />
      {view.button.reason ? (
        <AppText variant="caption" color={lightColors.textMuted}>
          {view.button.reason}
        </AppText>
      ) : null}
    </>
  );
  if (featured) return <View style={styles.stack}>{content}</View>;
  return <Card style={styles.stack}>{content}</Card>;
}

const styles = StyleSheet.create({
  stack: { gap: space.md },
  body: { minHeight: touch.min, gap: space.md, borderRadius: radius.lg },
  pressed: { opacity: 0.85 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  titleText: { flex: 1, gap: space.xs },
  chipRow: { flexDirection: 'row' },
  chip: {
    backgroundColor: lightColors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  meta: { gap: space.xs },
  upload: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.min },
  flex: { flex: 1 },
});

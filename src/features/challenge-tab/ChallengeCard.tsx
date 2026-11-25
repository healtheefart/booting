import { Pressable, View } from 'react-native';

import { AppButton, AppText, colors } from '@/components/ui';
import { IconTitle } from '@/src/features/challenges';

import type { CardView } from './card-view';
import { screenStrings } from './strings';

// 챌린지 카드(CTAB-R3, R4, R5, R8). 카드 몸통을 누르면 상세, [기록하기]를 누르면 촬영 모달.
// 기록 불가(시작 전·제한 중)이면 버튼을 끄고 이유를 보여 준다.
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
    <View
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 16,
        padding: 16,
        gap: 12,
        backgroundColor: colors.bg,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.openLabel(view.title, view.groupName)}
        onPress={onOpen}
        style={{ minHeight: 44, gap: 4 }}
      >
        <AppText size={20} weight="bold">
          <IconTitle icon={view.icon} title={view.title} />
        </AppText>
        <AppText size={14} color={colors.muted}>
          {view.groupName}
        </AppText>
        <AppText>{view.progress}</AppText>
        <AppText color={colors.muted}>{view.start ?? view.today}</AppText>
        {view.uploadLabel ? (
          <AppText weight="bold" color={colors.primary} accessibilityLiveRegion="polite">
            {view.uploadLabel}
          </AppText>
        ) : null}
      </Pressable>
      <AppButton
        label={s.record}
        accessibilityLabel={s.recordLabel(view.title)}
        disabled={!view.button.enabled}
        onPress={onRecord}
      />
      {view.button.reason ? (
        <AppText size={14} color={colors.muted}>
          {view.button.reason}
        </AppText>
      ) : null}
    </View>
  );
}

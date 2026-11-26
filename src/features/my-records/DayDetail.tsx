import { Image, View } from 'react-native';

import { AppButton, AppText, colors } from '@/components/ui';

import type { DayChallengeGroup } from './day-detail';
import { strings } from './strings';
import { dayRecordView } from './view';

// 날짜 상세(MY-R4, R5): 챌린지별 그날 기록과 [하루 영상 보기], 맨 아래 [이날 영상 합치기].
export function DayDetail({
  groups,
  urls,
  mergeDisabled,
  message,
  onViewReel,
  onMergeDay,
}: {
  groups: DayChallengeGroup[];
  urls: Record<string, string>;
  mergeDisabled: boolean;
  message: string | null;
  onViewReel: (challengeId: string) => void;
  onMergeDay: () => void;
}) {
  return (
    <View style={{ gap: 16 }}>
      {groups.map((g) => (
        <View
          key={g.challengeId}
          style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}
        >
          <View>
            <AppText weight="bold" size={18}>
              {g.icon ? `${g.icon} ` : ''}
              {g.title}
            </AppText>
            <AppText size={14} color={colors.muted}>
              {g.groupName}
            </AppText>
          </View>
          {g.records.map((r) => {
            const v = dayRecordView(r, urls);
            return (
              <View
                key={v.key}
                accessible
                accessibilityLabel={v.note ? `${v.line}, ${v.note}` : v.line}
                style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
              >
                {v.thumbUrl ? (
                  <Image source={{ uri: v.thumbUrl }} style={{ width: 48, height: 48, borderRadius: 8 }} />
                ) : (
                  <View style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: colors.border }} />
                )}
                <View style={{ flex: 1 }}>
                  <AppText>{v.line}</AppText>
                  {v.note ? (
                    <AppText size={14} color={colors.muted}>
                      {v.note}
                    </AppText>
                  ) : null}
                </View>
              </View>
            );
          })}
          {g.showReel ? (
            <AppButton
              label={strings.viewReel}
              accessibilityLabel={strings.viewReelLabel(g.title)}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.primary}
              onPress={() => onViewReel(g.challengeId)}
            />
          ) : null}
        </View>
      ))}
      <AppButton
        label={strings.mergeDay}
        accessibilityLabel={strings.mergeDayLabel}
        disabled={mergeDisabled}
        onPress={onMergeDay}
      />
      {message ? (
        <AppText color={colors.muted} accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

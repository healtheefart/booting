import { Image, StyleSheet, View } from 'react-native';

import { AppButton, AppText } from '@/components/ui';
import { lightColors, radius, shadow, space } from '@/src/lib/theme';

import type { DayChallengeGroup } from './day-detail';
import { strings } from './strings';
import { dayRecordView } from './view';

// 날짜 상세(MY-R4, R5): 챌린지별 그날 기록과 [하루 영상 보기], 맨 아래 [이날 영상 합치기].
// 챌린지마다 흰 면 하나에 그날 클립을 쌓아 보여 준다. 썸네일은 이미 받은 서명 URL(urls)로만 그린다.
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
    <View style={styles.root}>
      {groups.map((g) => (
        <View key={g.challengeId} style={styles.card}>
          <View>
            <AppText variant="heading" accessibilityRole="header">
              {g.icon ? `${g.icon} ` : ''}
              {g.title}
            </AppText>
            <AppText variant="caption" color={lightColors.textMuted}>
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
                style={styles.record}
              >
                {v.thumbUrl ? (
                  <Image source={{ uri: v.thumbUrl }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]} />
                )}
                <View style={styles.recordBody}>
                  <AppText variant="body">{v.line}</AppText>
                  {v.note ? (
                    <AppText variant="caption" color={lightColors.textMuted}>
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
              variant="secondary"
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
        <AppText
          variant="caption"
          color={lightColors.textMuted}
          accessibilityLiveRegion="polite"
          style={styles.message}
        >
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    backgroundColor: lightColors.surface,
    ...shadow.card,
  },
  record: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  thumb: { width: space.xxxl, height: space.xxxl, borderRadius: radius.sm },
  thumbEmpty: { backgroundColor: lightColors.surfaceMuted },
  recordBody: { flex: 1 },
  message: { textAlign: 'center' },
});

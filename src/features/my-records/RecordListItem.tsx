import { Image, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { control, lightColors, radius, shadow, space, touch } from '@/src/lib/theme';

import { strings } from './strings';
import type { DayStripView, ListRowView } from './view';

// 내 기록 목록 한 행(MY-R2, R7): 썸네일, 제목, 그룹 이름, 날짜·시각·입력값 요약. 올리는 중이면 표시한다.
// 같은 날 기록이 이어지는 첫 행 위에는 그날 클립 썸네일 띠(strip)를 둬서 쌓인 양을 먼저 보여 준다(디자인 중심 1).
// 띠는 행 레이블이 이미 읽는 내용이라 날짜 제목만 읽고 썸네일은 장식으로 숨긴다.
// onLongPress가 있으면 길게 눌러 지우기(REC-R12). 화면 읽기 사용자는 같은 동작을 접근성 동작으로 쓴다.
export function RecordListItem({
  view,
  strip,
  onLongPress,
  longPressLabel,
}: {
  view: ListRowView;
  strip?: DayStripView | null;
  onLongPress?: () => void;
  longPressLabel?: string;
}) {
  const action = onLongPress && longPressLabel ? { name: 'longpress', label: longPressLabel } : null;
  return (
    <View style={styles.root}>
      {strip ? <DayStrip strip={strip} /> : null}
      <Pressable
        accessible
        accessibilityLabel={view.a11y}
        accessibilityActions={action ? [action] : undefined}
        onAccessibilityAction={(e) => {
          if (action && e.nativeEvent.actionName === 'longpress') onLongPress?.();
        }}
        onLongPress={action ? onLongPress : undefined}
        style={styles.card}
      >
        {view.thumbUrl ? (
          <Image source={{ uri: view.thumbUrl }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]} />
        )}
        <View style={styles.body}>
          <AppText variant="label" numberOfLines={2}>
            {view.title}
          </AppText>
          <AppText variant="caption" color={lightColors.textMuted} numberOfLines={1}>
            {view.groupName}
          </AppText>
          <AppText variant="caption">
            {view.dateLabel} {view.line}
          </AppText>
          {view.uploading ? (
            <View style={styles.uploading}>
              <Icon name="upload" size={space.lg} color={lightColors.accent} />
              <AppText variant="caption" weight="bold" color={lightColors.accent}>
                {strings.uploading}
              </AppText>
            </View>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

/** 그날 클립 썸네일 띠. 서명 URL이 있는 클립은 썸네일, 없으면 채움(fill) 칸, 올리는 중이면 빈(track) 칸. */
export function DayStrip({ strip }: { strip: DayStripView }) {
  return (
    <View style={styles.strip}>
      <AppText variant="caption" weight="bold" color={lightColors.textMuted} accessibilityRole="header">
        {strip.title}
      </AppText>
      <View style={styles.stripRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {strip.thumbs.map((t) =>
          t.url ? (
            <Image key={t.key} source={{ uri: t.url }} style={styles.stripThumb} />
          ) : (
            <View
              key={t.key}
              style={[styles.stripThumb, { backgroundColor: t.uploading ? lightColors.track : lightColors.fill }]}
            />
          ),
        )}
        {strip.moreLabel ? (
          <AppText variant="caption" color={lightColors.textMuted}>
            {strip.moreLabel}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const THUMB = control.buttonHeight;
const STRIP_THUMB = space.xxl;

const styles = StyleSheet.create({
  root: { gap: space.sm },
  card: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    minHeight: touch.min,
    borderRadius: radius.md,
    backgroundColor: lightColors.surface,
    ...shadow.card,
  },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
  thumbEmpty: { backgroundColor: lightColors.surfaceMuted },
  body: { flex: 1, gap: space.xs / 2 },
  uploading: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  strip: { gap: space.xs, paddingTop: space.xs },
  stripRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.xs },
  stripThumb: { width: STRIP_THUMB, height: STRIP_THUMB, borderRadius: radius.sm },
});

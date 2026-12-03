import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

import { fillShape, type FillLevel } from './fill-level';
import type { MonthCells } from './pending';
import { strings } from './strings';
import { dayCellView, monthTitle, weekRows } from './view';

// 월 캘린더(MY-R3, R7). 칸 표시는 값(dayCellView, fillShape)을 그리기만 한다.
// 날짜 칸은 그날 쌓인 클립 수만큼 채워진다(디자인 중심 1, dayFillLevel). 채움(fill) 위에는 글자·이모지를 두지 않으므로
// 날짜 숫자는 채움 칸 위에, 챌린지 아이콘과 "+N"은 채움 칸 아래에 둔다.
// 큰 글씨 모드에서도 칸이 깨지지 않게 표시 아이콘 크기는 고정(글씨 배율을 곱하지 않는다).
const MARK_SIZE = 14;
const MORE_SIZE = 11;

export function MonthCalendar({
  month,
  cells,
  fillLevels,
  today,
  selectedDay,
  onPrev,
  onNext,
  onDayPress,
}: {
  month: string;
  cells: MonthCells;
  /** 날짜별 채움 단계(monthFillLevels). 없는 날은 0 */
  fillLevels: Record<string, FillLevel>;
  today: string;
  selectedDay: string | null;
  onPrev: () => void;
  onNext: () => void;
  onDayPress: (dayKey: string, hasRecords: boolean) => void;
}) {
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.prevMonthLabel}
          onPress={onPrev}
          hitSlop={space.xs}
          style={styles.navButton}
        >
          <Icon name="back" color={lightColors.accent} />
        </Pressable>
        <AppText variant="heading" accessibilityRole="header">
          {monthTitle(month)}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.nextMonthLabel}
          onPress={onNext}
          hitSlop={space.xs}
          style={styles.navButton}
        >
          <Icon name="forward" color={lightColors.accent} />
        </Pressable>
      </View>
      <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {strings.weekdays.map((w) => (
          <View key={w} style={styles.weekday}>
            <AppText variant="caption" color={lightColors.textMuted}>
              {w}
            </AppText>
          </View>
        ))}
      </View>
      {weekRows(month).map((week, wi) => (
        <View key={`${month}-w${wi}`} style={styles.row}>
          {week.map((cell, ci) => {
            if (cell === null) return <View key={`${month}-w${wi}-${ci}`} style={styles.empty} />;
            const v = dayCellView(cell.dayKey, cells[cell.dayKey], today, selectedDay);
            const shape = fillShape(fillLevels[cell.dayKey] ?? 0);
            return (
              <Pressable
                key={cell.dayKey}
                accessibilityRole="button"
                accessibilityLabel={v.a11y}
                accessibilityState={{ selected: v.selected, disabled: !v.hasRecords }}
                onPress={() => onDayPress(v.dayKey, v.hasRecords)}
                style={[
                  styles.cell,
                  {
                    borderColor: v.selected ? lightColors.accent : v.isToday ? lightColors.textMuted : 'transparent',
                    borderWidth: v.selected ? 2 : 1,
                    opacity: v.pending ? 0.7 : 1,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  weight={v.isToday ? 'bold' : 'normal'}
                  color={v.isToday ? lightColors.accent : lightColors.text}
                >
                  {v.dayNumber}
                </AppText>
                {/* 채움 칸: 장식(그날 기록 수는 칸 레이블이 읽는다) */}
                <View style={[styles.block, { backgroundColor: lightColors[shape.base] }]}>
                  {shape.ratio > 0 && shape.ratio < 1 ? (
                    <View style={[styles.blockFill, { height: `${Math.round(shape.ratio * 100)}%` }]} />
                  ) : null}
                </View>
                {v.marks.length > 0 ? (
                  <View style={styles.marks}>
                    {v.marks.map((m, mi) =>
                      m.kind === 'icon' ? (
                        // 칸 크기가 정해져 있어 글씨 크기는 고정하고, OS 배율 상한(SOC-R8)만 AppText로 적용한다.
                        <AppText key={mi} style={styles.markIcon}>
                          {m.icon}
                        </AppText>
                      ) : (
                        <View key={mi} style={styles.markDot} />
                      ),
                    )}
                  </View>
                ) : null}
                {v.moreLabel ? (
                  <AppText color={lightColors.textMuted} style={styles.more}>
                    {v.moreLabel}
                  </AppText>
                ) : null}
                {v.pending ? <View style={styles.pendingDot} /> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navButton: {
    minWidth: touch.min,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  row: { flexDirection: 'row', gap: space.xs },
  weekday: { flex: 1, alignItems: 'center', paddingVertical: space.xs },
  empty: { flex: 1 },
  cell: {
    flex: 1,
    minHeight: touch.min,
    alignItems: 'center',
    paddingTop: space.xs,
    paddingBottom: space.xs,
    paddingHorizontal: space.xs / 2,
    gap: space.xs / 2,
    borderRadius: radius.sm,
  },
  block: {
    alignSelf: 'stretch',
    height: space.xl,
    borderRadius: radius.sm,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  blockFill: { backgroundColor: lightColors.fill },
  marks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 1 },
  markIcon: { fontSize: MARK_SIZE - 2, lineHeight: MARK_SIZE + 2 },
  markDot: {
    width: space.sm,
    height: space.sm,
    borderRadius: radius.pill,
    margin: space.xs - 1,
    backgroundColor: lightColors.accent,
  },
  more: { fontSize: MORE_SIZE, lineHeight: MORE_SIZE + 2 },
  pendingDot: {
    position: 'absolute',
    top: space.xs,
    right: space.xs,
    width: space.sm - 2,
    height: space.sm - 2,
    borderRadius: radius.pill,
    backgroundColor: lightColors.danger,
  },
});

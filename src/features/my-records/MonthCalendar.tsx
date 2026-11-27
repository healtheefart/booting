import { Pressable, View } from 'react-native';

import { AppButton, AppText, colors } from '@/components/ui';

import type { MonthCells } from './pending';
import { strings } from './strings';
import { dayCellView, monthTitle, weekRows } from './view';

// 월 캘린더(MY-R3, R7). 칸 표시는 값(dayCellView)을 그리기만 한다.
// 큰 글씨 모드에서도 칸이 깨지지 않게 표시 아이콘 크기는 고정(글씨 배율을 곱하지 않는다).
const MARK_SIZE = 14;

export function MonthCalendar({
  month,
  cells,
  today,
  selectedDay,
  onPrev,
  onNext,
  onDayPress,
}: {
  month: string;
  cells: MonthCells;
  today: string;
  selectedDay: string | null;
  onPrev: () => void;
  onNext: () => void;
  onDayPress: (dayKey: string, hasRecords: boolean) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppButton
          label={strings.prevMonth}
          accessibilityLabel={strings.prevMonthLabel}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          onPress={onPrev}
          style={{ minHeight: 44 }}
        />
        <AppText size={18} weight="bold" accessibilityRole="header">
          {monthTitle(month)}
        </AppText>
        <AppButton
          label={strings.nextMonth}
          accessibilityLabel={strings.nextMonthLabel}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          onPress={onNext}
          style={{ minHeight: 44 }}
        />
      </View>
      <View style={{ flexDirection: 'row' }} importantForAccessibility="no-hide-descendants">
        {strings.weekdays.map((w) => (
          <View key={w} style={{ flex: 1, alignItems: 'center', paddingVertical: 4 }}>
            <AppText size={14} color={colors.muted}>
              {w}
            </AppText>
          </View>
        ))}
      </View>
      {weekRows(month).map((week, wi) => (
        <View key={`${month}-w${wi}`} style={{ flexDirection: 'row' }}>
          {week.map((cell, ci) => {
            if (cell === null) return <View key={`${month}-w${wi}-${ci}`} style={{ flex: 1 }} />;
            const v = dayCellView(cell.dayKey, cells[cell.dayKey], today, selectedDay);
            return (
              <Pressable
                key={cell.dayKey}
                accessibilityRole="button"
                accessibilityLabel={v.a11y}
                accessibilityState={{ selected: v.selected, disabled: !v.hasRecords }}
                onPress={() => onDayPress(v.dayKey, v.hasRecords)}
                style={{
                  flex: 1,
                  minHeight: 64,
                  alignItems: 'center',
                  paddingTop: 4,
                  gap: 2,
                  borderRadius: 8,
                  borderWidth: v.selected ? 2 : 1,
                  borderColor: v.selected ? colors.primary : v.isToday ? colors.muted : 'transparent',
                  opacity: v.pending ? 0.7 : 1,
                }}
              >
                <AppText size={14} weight={v.isToday ? 'bold' : 'normal'}>
                  {v.dayNumber}
                </AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 1 }}>
                  {v.marks.map((m, mi) =>
                    m.kind === 'icon' ? (
                      // 칸 크기가 정해져 있어 글씨 크기는 고정하고, OS 배율 상한(SOC-R8)만 AppText로 적용한다.
                      <AppText key={mi} style={{ fontSize: MARK_SIZE - 2, lineHeight: MARK_SIZE + 2 }}>
                        {m.icon}
                      </AppText>
                    ) : (
                      <View
                        key={mi}
                        style={{ width: 8, height: 8, borderRadius: 4, margin: 3, backgroundColor: colors.primary }}
                      />
                    ),
                  )}
                </View>
                {v.moreLabel ? (
                  <AppText color={colors.muted} style={{ fontSize: 11, lineHeight: 13 }}>
                    {v.moreLabel}
                  </AppText>
                ) : null}
                {v.pending ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: colors.error,
                    }}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

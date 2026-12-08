import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton, AppText, AppTextInput } from '@/components/ui';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

import {
  MAX_ALARMS,
  newAlarmDraft,
  REPEAT_COUNTS,
  REPEAT_INTERVALS,
  type AlarmDraft,
  type AlarmDraftItem,
  type AlarmRepeat,
} from './schema';
import { alarmStrings as s, WEEKDAY_NAMES } from './strings';

// 챌린지 알림 편집(CHL-R19, R23): 알림 3개까지(요일 칩 + 시·분 숫자 입력), 다시 알림(끔 / 10·20·30·60분 / 1~3번).
// 값은 밖에서 받는 controlled 컴포넌트다(만들기·수정 화면이 상태를 가진다). 훅을 쓰지 않는다.
// 모든 칩·버튼에 접근성 레이블을 붙이고 터치 영역은 touch.min 이상이다(core-beliefs 4).

type Props = { value: AlarmDraft; onChange: (next: AlarmDraft) => void; disabled?: boolean };

/** 켜고 끄는 칩(요일: checkbox) 또는 하나 고르기(다시 알림: radio) */
function chip(opts: {
  key: string;
  label: string;
  accessibilityLabel: string;
  role: 'checkbox' | 'radio';
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      key={opts.key}
      accessibilityRole={opts.role}
      accessibilityLabel={opts.accessibilityLabel}
      accessibilityState={{ checked: opts.selected, disabled: opts.disabled }}
      disabled={opts.disabled}
      onPress={opts.onPress}
      style={[styles.chip, opts.selected && styles.chipOn, opts.disabled && styles.chipDisabled]}
    >
      <AppText variant="label" color={opts.selected ? lightColors.accent : lightColors.text}>
        {opts.label}
      </AppText>
    </Pressable>
  );
}

export function AlarmEditor({ value, onChange, disabled = false }: Props) {
  const full = value.alarms.length >= MAX_ALARMS;
  const setAlarm = (i: number, next: AlarmDraftItem) =>
    onChange({ ...value, alarms: value.alarms.map((a, j) => (j === i ? next : a)) });
  const removeAlarm = (i: number) => onChange({ ...value, alarms: value.alarms.filter((_, j) => j !== i) });
  const setRepeat = (repeat: AlarmRepeat) => onChange({ ...value, repeat });
  const repeat = value.repeat;

  return (
    <View style={styles.section}>
      <AppText variant="heading" accessibilityRole="header">
        {s.sectionTitle}
      </AppText>
      <AppText variant="caption" color={lightColors.textMuted}>
        {s.dawnNote}
      </AppText>

      {value.alarms.map((a, i) => {
        const n = i + 1;
        return (
          <View key={i} style={styles.alarm}>
            <View style={styles.alarmHeader}>
              <AppText variant="label" accessibilityRole="header">
                {s.alarmTitle(n)}
              </AppText>
              <AppButton
                label={s.remove}
                accessibilityLabel={s.removeLabel(n)}
                variant="ghost"
                icon="trash"
                disabled={disabled}
                onPress={() => removeAlarm(i)}
                style={styles.smallButton}
              />
            </View>
            <View style={styles.chips}>
              {WEEKDAY_NAMES.map((day, d) => {
                const wd = d + 1;
                const on = a.weekdays.includes(wd);
                return chip({
                  key: day,
                  label: day,
                  accessibilityLabel: s.weekdayLabel(n, day),
                  role: 'checkbox',
                  selected: on,
                  disabled,
                  onPress: () =>
                    setAlarm(i, {
                      ...a,
                      weekdays: on ? a.weekdays.filter((x) => x !== wd) : [...a.weekdays, wd].sort((x, y) => x - y),
                    }),
                });
              })}
            </View>
            <View style={styles.timeRow}>
              <View style={styles.timeField}>
                <AppTextInput
                  label={s.hour}
                  accessibilityLabel={s.hourLabel(n)}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={a.hour}
                  editable={!disabled}
                  onChangeText={(hour) => setAlarm(i, { ...a, hour })}
                />
              </View>
              <View style={styles.timeField}>
                <AppTextInput
                  label={s.minute}
                  accessibilityLabel={s.minuteLabel(n)}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={a.minute}
                  editable={!disabled}
                  onChangeText={(minute) => setAlarm(i, { ...a, minute })}
                />
              </View>
            </View>
          </View>
        );
      })}

      <AppButton
        label={s.add}
        accessibilityLabel={s.addLabel}
        variant="secondary"
        icon="add"
        disabled={disabled || full}
        onPress={() => {
          if (disabled || full) return;
          onChange({ ...value, alarms: [...value.alarms, newAlarmDraft()] });
        }}
      />
      {full ? (
        <AppText variant="caption" color={lightColors.textMuted}>
          {s.limitNote}
        </AppText>
      ) : null}

      {value.alarms.length > 0 ? (
        <View style={styles.repeat}>
          <AppText variant="label" accessibilityRole="header">
            {s.repeatTitle}
          </AppText>
          <View accessibilityRole="radiogroup" style={styles.chips}>
            {chip({
              key: 'off',
              label: s.repeatOff,
              accessibilityLabel: s.repeatOffLabel,
              role: 'radio',
              selected: repeat === null,
              disabled,
              onPress: () => setRepeat(null),
            })}
            {REPEAT_INTERVALS.map((min) =>
              chip({
                key: `i${min}`,
                label: s.repeatInterval(min),
                accessibilityLabel: s.repeatIntervalLabel(min),
                role: 'radio',
                selected: repeat?.intervalMin === min,
                disabled,
                // 처음 켜면 1번부터, 간격만 바꾸면 횟수는 그대로
                onPress: () => setRepeat({ intervalMin: min, count: repeat?.count ?? 1 }),
              }),
            )}
          </View>
          {repeat !== null ? (
            <View accessibilityRole="radiogroup" style={styles.chips}>
              {REPEAT_COUNTS.map((count) =>
                chip({
                  key: `c${count}`,
                  label: s.repeatCount(count),
                  accessibilityLabel: s.repeatCountLabel(count),
                  role: 'radio',
                  selected: repeat.count === count,
                  disabled,
                  onPress: () => setRepeat({ intervalMin: repeat.intervalMin, count }),
                }),
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  alarm: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: lightColors.border,
    backgroundColor: lightColors.surface,
  },
  alarmHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  smallButton: { minHeight: touch.min, paddingHorizontal: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: touch.min,
    minWidth: touch.min,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: lightColors.border,
    backgroundColor: lightColors.surface,
  },
  chipOn: { borderWidth: 2, borderColor: lightColors.accent, backgroundColor: lightColors.accentSoft },
  chipDisabled: { opacity: 0.5 },
  timeRow: { flexDirection: 'row', gap: space.md },
  timeField: { flex: 1 },
  repeat: { gap: space.sm },
});

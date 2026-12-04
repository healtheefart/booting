import { View } from 'react-native';

import { AppText } from '@/components/ui';
import { lightColors, space } from '@/src/lib/theme';
import { addDays } from '@/src/lib/day-key';

import { EDIT_MAX_DAYS, type EditDraft } from './edit-form';
import { LabeledInput, SmallButton, ToggleRow } from './form-builder/form-parts';
import { monthDay } from './form-builder/summary';
import { challengeStrings } from './strings';
import type { ChallengeType } from './types';

// 수정 화면의 입력 조각(CHL-R11, R15). 종류·입력 항목·기록 제한은 바꿀 수 없어서 보여 주지 않는다.
const s = challengeStrings.edit;

export function ChallengeEditFields({
  type,
  startDate,
  draft,
  onChange,
}: {
  type: ChallengeType;
  startDate: string;
  draft: EditDraft;
  onChange: (next: EditDraft) => void;
}) {
  return (
    <View style={{ gap: space.xl }}>
      <LabeledInput
        label={s.titleLabel}
        accessibilityLabel={s.titleLabel}
        hint={s.titleHint}
        value={draft.title}
        onChangeText={(title) => onChange({ ...draft, title })}
        maxLength={40}
      />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">{s.daysLabel}</AppText>
        <AppText variant="body" color={lightColors.textMuted}>
          {s.startInfo(monthDay(startDate))}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <SmallButton
            label="-"
            symbol
            accessibilityLabel={s.daysMinus}
            disabled={draft.days <= 1}
            onPress={() => onChange({ ...draft, days: Math.max(1, draft.days - 1) })}
          />
          <AppText variant="heading" accessibilityLabel={s.daysValue(draft.days)}>
            {s.daysValue(draft.days)}
          </AppText>
          <SmallButton
            label="+"
            symbol
            accessibilityLabel={s.daysPlus}
            disabled={draft.days >= EDIT_MAX_DAYS}
            onPress={() => onChange({ ...draft, days: Math.min(EDIT_MAX_DAYS, draft.days + 1) })}
          />
        </View>
        <AppText variant="body" color={lightColors.textMuted}>
          {s.endInfo(monthDay(addDays(startDate, draft.days - 1)))}
        </AppText>
      </View>
      <LabeledInput
        label={s.goalLabel[type]}
        accessibilityLabel={s.goalLabel[type]}
        keyboardType={type === 'accumulate' ? 'decimal-pad' : 'number-pad'}
        value={draft.goal}
        onChangeText={(goal) => onChange({ ...draft, goal })}
        maxLength={14}
      />
      <ToggleRow
        label={s.rankingLabel}
        hint={s.rankingHint}
        accessibilityLabel={s.rankingLabel}
        value={draft.ranking}
        onValueChange={(ranking) => onChange({ ...draft, ranking })}
      />
      <AppText variant="caption" color={lightColors.textMuted}>
        {s.lockedNote}
      </AppText>
    </View>
  );
}

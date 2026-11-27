import { View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import { EmojiPickerField } from '../emoji-picker';
import { LIMITS } from '../create-schema';
import { challengeStrings } from '../strings';
import type { ChallengeType, FieldKind } from '../types';
import {
  addField,
  eligibleMetricFields,
  moveField,
  removeField,
  setMetric,
  setType,
  updateField,
  type Draft,
  type LimitMode,
} from './draft';
import { IconTitle } from '../icon-title';
import { Choice, LabeledInput, SmallButton, ToggleRow } from './form-parts';
import { summaryLines } from './summary';

// 마법사 5단계 화면 조각(설계 04-challenges: ① 종류 ② 제목·기간·목표 ③ 입력 항목 ④ 기록 제한 ⑤ 확인).
// 값 바꾸기와 검증은 draft.ts의 순수 함수가 한다. 여기서는 그리기만 한다.
const s = challengeStrings.wizard;

type StepProps = { draft: Draft; onChange: (next: Draft) => void };

const TYPES: ChallengeType[] = ['proof', 'budget', 'accumulate'];
const KINDS: FieldKind[] = ['number', 'text', 'select', 'boolean'];
const DAY_PRESETS = [7, 14, 30];
const MAX_DAYS = 365;

export function StepType({ draft, onChange }: StepProps) {
  return (
    <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
      {TYPES.map((t) => (
        <Choice
          key={t}
          label={s.types[t].name}
          description={s.types[t].desc}
          selected={draft.type === t}
          accessibilityLabel={`${s.types[t].name}. ${s.types[t].desc}`}
          onPress={() => onChange(setType(draft, t))}
        />
      ))}
    </View>
  );
}

export function StepBasics({ draft, onChange }: StepProps) {
  const type = draft.type;
  return (
    <View style={{ gap: 20 }}>
      <LabeledInput
        label={s.titleLabel}
        accessibilityLabel={s.titleLabel}
        hint={s.titleHint}
        placeholder={s.titlePlaceholder}
        value={draft.title}
        onChangeText={(title) => onChange({ ...draft, title })}
        maxLength={40}
      />
      <EmojiPickerField value={draft.icon} onChange={(icon) => onChange({ ...draft, icon })} />
      <View style={{ gap: 8 }}>
        <AppText weight="bold">{s.startLabel}</AppText>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Choice
              label={s.startToday}
              selected={draft.startOffset === 0}
              accessibilityLabel={s.startToday}
              onPress={() => onChange({ ...draft, startOffset: 0 })}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Choice
              label={s.startTomorrow}
              selected={draft.startOffset === 1}
              accessibilityLabel={s.startTomorrow}
              onPress={() => onChange({ ...draft, startOffset: 1 })}
            />
          </View>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <AppText weight="bold">{s.daysLabel}</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <SmallButton
            label="-"
            accessibilityLabel={s.daysMinus}
            disabled={draft.days <= 1}
            onPress={() => onChange({ ...draft, days: Math.max(1, draft.days - 1) })}
          />
          <AppText size={20} weight="bold" accessibilityLabel={s.daysValue(draft.days)}>
            {s.daysValue(draft.days)}
          </AppText>
          <SmallButton
            label="+"
            accessibilityLabel={s.daysPlus}
            disabled={draft.days >= MAX_DAYS}
            onPress={() => onChange({ ...draft, days: Math.min(MAX_DAYS, draft.days + 1) })}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {DAY_PRESETS.map((n) => (
            <SmallButton
              key={n}
              label={s.daysPreset(n)}
              accessibilityLabel={s.daysPresetLabel(n)}
              onPress={() => onChange({ ...draft, days: n })}
            />
          ))}
        </View>
      </View>
      {type !== null ? (
        <LabeledInput
          label={s.goalLabel[type]}
          accessibilityLabel={s.goalLabel[type]}
          placeholder={s.goalPlaceholder[type]}
          keyboardType={type === 'accumulate' ? 'decimal-pad' : 'number-pad'}
          value={draft.goal}
          onChangeText={(goal) => onChange({ ...draft, goal })}
          maxLength={14}
        />
      ) : null}
      <ToggleRow
        label={s.rankingLabel}
        hint={s.rankingHint}
        accessibilityLabel={s.rankingLabel}
        value={draft.ranking}
        onValueChange={(ranking) => onChange({ ...draft, ranking })}
      />
    </View>
  );
}

export function StepFields({ draft, onChange }: StepProps) {
  const needsMetric = draft.type === 'budget' || draft.type === 'accumulate';
  const eligible = eligibleMetricFields(draft);
  const full = draft.fields.length >= LIMITS.fields;
  return (
    <View style={{ gap: 16 }}>
      <AppText color={colors.muted}>{s.fieldsIntro[draft.type ?? 'proof']}</AppText>
      {needsMetric && eligible.length === 0 ? (
        <AppText color={colors.error} accessibilityRole="alert">
          {s.fieldsNumberNeeded}
        </AppText>
      ) : null}
      {draft.fields.map((f, i) => {
        const n = i + 1;
        return (
          <View
            key={f.key}
            style={{ gap: 10, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}
          >
            <AppText weight="bold">{s.fieldN(n)}</AppText>
            <LabeledInput
              accessibilityLabel={s.fieldLabelLabel(n)}
              placeholder={s.fieldLabelPlaceholder}
              value={f.label}
              onChangeText={(label) => onChange(updateField(draft, i, { label }))}
              maxLength={30}
            />
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {KINDS.map((k) => (
                <SmallButtonChoice
                  key={k}
                  label={s.fieldKinds[k]}
                  selected={f.kind === k}
                  accessibilityLabel={s.fieldKindLabel(n, s.fieldKinds[k])}
                  onPress={() => onChange(updateField(draft, i, { kind: k }))}
                />
              ))}
            </View>
            {f.kind === 'number' ? (
              <LabeledInput
                label={s.fieldUnit}
                accessibilityLabel={s.fieldUnitLabel(n)}
                placeholder={s.fieldUnitPlaceholder}
                value={f.unit}
                onChangeText={(unit) => onChange(updateField(draft, i, { unit }))}
                maxLength={10}
              />
            ) : null}
            {f.kind === 'select' ? (
              <View style={{ gap: 8 }}>
                <AppText weight="bold">{s.optionsLabel}</AppText>
                {f.options.map((o, oi) => (
                  <View key={oi} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <LabeledInput
                        accessibilityLabel={s.optionLabel(n, oi + 1)}
                        placeholder={s.optionPlaceholder(oi + 1)}
                        value={o}
                        onChangeText={(v) =>
                          onChange(updateField(draft, i, { options: f.options.map((x, xi) => (xi === oi ? v : x)) }))
                        }
                        maxLength={30}
                      />
                    </View>
                    <SmallButton
                      label={s.optionRemove}
                      accessibilityLabel={s.optionRemoveLabel(n, oi + 1)}
                      onPress={() =>
                        onChange(updateField(draft, i, { options: f.options.filter((_, xi) => xi !== oi) }))
                      }
                    />
                  </View>
                ))}
                <SmallButton
                  label={s.optionAdd}
                  accessibilityLabel={s.optionAddLabel(n)}
                  disabled={f.options.length >= LIMITS.optionsMax}
                  onPress={() => onChange(updateField(draft, i, { options: [...f.options, ''] }))}
                />
              </View>
            ) : null}
            <ToggleRow
              label={s.fieldRequired}
              accessibilityLabel={s.fieldRequiredLabel(n)}
              value={f.required}
              onValueChange={(required) => onChange(updateField(draft, i, { required }))}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SmallButton
                label={s.moveUp}
                accessibilityLabel={s.moveUpLabel(n)}
                disabled={i === 0}
                onPress={() => onChange(moveField(draft, i, -1))}
              />
              <SmallButton
                label={s.moveDown}
                accessibilityLabel={s.moveDownLabel(n)}
                disabled={i === draft.fields.length - 1}
                onPress={() => onChange(moveField(draft, i, 1))}
              />
              <SmallButton
                label={s.removeField}
                accessibilityLabel={s.removeFieldLabel(n)}
                danger
                onPress={() => onChange(removeField(draft, i))}
              />
            </View>
          </View>
        );
      })}
      {needsMetric && eligible.length >= 2 ? (
        <View style={{ gap: 8 }}>
          <AppText weight="bold">{s.metricLabel}</AppText>
          <AppText size={14} color={colors.muted}>
            {s.metricHint}
          </AppText>
          <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
            {eligible.map((f) => {
              const name = f.label.trim() || s.fieldBlank(draft.fields.indexOf(f) + 1);
              return (
                <Choice
                  key={f.key}
                  label={name}
                  selected={draft.metricKey === f.key}
                  accessibilityLabel={s.metricPick(name)}
                  onPress={() => onChange(setMetric(draft, f.key))}
                />
              );
            })}
          </View>
        </View>
      ) : null}
      {full ? <AppText color={colors.muted}>{s.fieldsFull}</AppText> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {KINDS.map((k) => (
          <SmallButton
            key={k}
            label={`+ ${s.fieldKinds[k]}`}
            accessibilityLabel={s.addFieldLabel(s.fieldKinds[k])}
            disabled={full}
            onPress={() => onChange(addField(draft, k))}
          />
        ))}
      </View>
    </View>
  );
}

function SmallButtonChoice({
  label,
  selected,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  selected: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <View style={{ minWidth: 80 }}>
      <Choice label={label} selected={selected} accessibilityLabel={accessibilityLabel} onPress={onPress} />
    </View>
  );
}

const MODES: LimitMode[] = ['none', 'per_day', 'interval'];

export function StepLimit({ draft, onChange }: StepProps) {
  return (
    <View style={{ gap: 16 }}>
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {MODES.map((m) => (
          <Choice
            key={m}
            label={s.limitModes[m]}
            selected={draft.limitMode === m}
            accessibilityLabel={s.limitModes[m]}
            onPress={() => onChange({ ...draft, limitMode: m })}
          />
        ))}
      </View>
      {draft.limitMode !== 'none' ? (
        <LabeledInput
          label={draft.limitMode === 'per_day' ? s.limitPerDay : s.limitInterval}
          accessibilityLabel={s.limitValueLabel[draft.limitMode]}
          keyboardType="number-pad"
          value={draft.limitValue}
          onChangeText={(limitValue) => onChange({ ...draft, limitValue })}
          maxLength={2}
        />
      ) : null}
      <AppText size={14} color={colors.muted}>
        {s.limitNote}
      </AppText>
    </View>
  );
}

export function StepConfirm({ draft, today }: { draft: Draft; today: string }) {
  return (
    <View style={{ gap: 12 }}>
      {summaryLines(draft, today).map((line) => (
        <View
          key={line.label}
          accessible
          accessibilityLabel={`${line.label} ${line.value}`}
          style={{ flexDirection: 'row', gap: 12, minHeight: 44, alignItems: 'center' }}
        >
          <AppText color={colors.muted} style={{ width: 88 }}>
            {line.label}
          </AppText>
          <AppText weight="bold" style={{ flex: 1 }}>
            {line.icon ? <IconTitle icon={line.icon} title={draft.title.trim()} /> : line.value}
          </AppText>
        </View>
      ))}
    </View>
  );
}

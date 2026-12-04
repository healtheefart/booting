import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, type ReactNode } from 'react';
import { Controller, useForm, type FieldValues } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { AppButton, AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { lightColors, radius, space, touch } from '@/src/lib/theme';
import { buildZodSchema, type ChallengeField } from '@/src/features/challenges';
import { addAmount, AMOUNT_STEPS, isAmountField } from './amount-quick';
import { nextChoice } from './last-values';
import { recordStrings } from './strings';

// 동적 입력 폼(REC-R5): 챌린지의 입력 항목(sort_order 순서)으로 zod 스키마를 만들고 react-hook-form이 검증한다.
// 필수 누락·형식 오류는 저장을 막고 항목 옆에 오류를 보여 준다. 숫자 항목의 단위는 라벨과 입력란 옆에 보인다.
// 한 화면 미리보기(REC-R4): `top`(머리말·영상)을 같은 스크롤 맨 위에 두고, 아래에 항목과 [다시 찍기]·[저장]을 둔다.
// 입력 항목이 없으면 빈 폼 안내 없이 버튼만 보인다(#207 P-2).
// 지난 입력값(REC-R19): `defaultValues`로 고르기·예/아니요를 미리 채운다. 다른 값을 누르면 바꾸고,
// 필수가 아닌 항목은 고른 것을 다시 누르면 비운다.
// 금액 빠른 입력(REC-R20): 단위가 "원"인 숫자 항목은 입력란 아래에 [+1만][+5천][+1천][지우기]를 둔다.
// 앱 검증은 편의용이고 DB 트리거가 같은 규칙을 다시 검사한다(REC-R7).

const MIN_TARGET = touch.min + space.xs;

export function RecordForm({
  fields,
  nonNegativeKey,
  saving,
  error,
  onSubmit,
  onRetake,
  top,
  defaultValues,
}: {
  fields: ChallengeField[];
  nonNegativeKey?: string;
  saving: boolean;
  error: string | null;
  onSubmit: (values: Record<string, unknown>) => void;
  onRetake: () => void;
  /** 맨 위 머리말·영상. 함수면 폼의 지금 값으로 그린다(미리보기 글자판, REC-R4). */
  top?: ReactNode | ((values: Record<string, unknown>) => ReactNode);
  /** 처음 값(지난 입력값 미리 채우기, REC-R19). 한 화면이 열릴 때 한 번만 읽는다. */
  defaultValues?: Record<string, unknown>;
}) {
  const p = recordStrings.preview;
  const s = recordStrings.form;
  const schema = useMemo(() => buildZodSchema(fields, { nonNegativeKey }), [fields, nonNegativeKey]);
  const { control, handleSubmit, watch } = useForm<FieldValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValues ?? {},
  });
  const values = watch();

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: lightColors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.xl }}
        keyboardShouldPersistTaps="handled"
      >
        {typeof top === 'function' ? top(values) : top}
        {fields.map((f) => (
          <Controller
            key={f.key}
            control={control}
            name={f.key}
            render={({ field, fieldState }) => (
              <View style={{ gap: space.sm }}>
                <AppText variant="label" nativeID={`label-${f.key}`}>
                  {s.fieldLabel(f.label, f.unit)}
                  {f.required ? ` · ${s.required}` : ''}
                </AppText>
                <FieldInput field={f} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                {isAmountField(f) ? <AmountQuickInput value={field.value} onChange={field.onChange} /> : null}
                {fieldState.error ? (
                  <AppText variant="caption" color={lightColors.danger} accessibilityLiveRegion="polite">
                    {fieldState.error.message}
                  </AppText>
                ) : null}
              </View>
            )}
          />
        ))}
        {error ? (
          <AppText variant="caption" color={lightColors.danger} accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <AppButton
            label={p.retake}
            accessibilityLabel={p.retakeLabel}
            variant="secondary"
            icon="refresh"
            onPress={onRetake}
            disabled={saving}
            style={{ flex: 1 }}
          />
          <AppButton
            label={s.save}
            accessibilityLabel={s.saveLabel}
            icon="check"
            onPress={() => void handleSubmit((values) => onSubmit(values))()}
            disabled={saving}
            style={{ flex: 2 }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** 금액 빠른 입력 버튼 줄(REC-R20). 누를 때마다 지금 값에 더하고, [지우기]는 입력란을 비운다. */
export function AmountQuickInput({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const q = recordStrings.amountQuick;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {AMOUNT_STEPS.map((step) => (
        <AppButton
          key={step}
          label={q.add[step]}
          accessibilityLabel={q.addLabel[step]}
          variant="secondary"
          onPress={() => onChange(addAmount(value, step))}
          style={quickButtonStyle}
        />
      ))}
      <AppButton
        label={q.clear}
        accessibilityLabel={q.clearLabel}
        variant="secondary"
        onPress={() => onChange('')}
        style={quickButtonStyle}
      />
    </View>
  );
}

export function FieldInput({
  field,
  value,
  onChange,
  onBlur,
}: {
  field: ChallengeField;
  value: unknown;
  onChange: (v: unknown) => void;
  onBlur: () => void;
}) {
  const s = recordStrings.form;
  const a11yLabel = s.fieldLabel(field.label, field.unit);
  // 큰 글씨 모드면 입력 글자도 키운다(AUTH-R6).
  const fontSize = useFontSize(INPUT_FONT_SIZE);
  const maxFontScale = useMaxFontScale();
  switch (field.kind) {
    case 'number':
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <TextInput
            maxFontSizeMultiplier={maxFontScale}
            accessibilityLabel={a11yLabel}
            keyboardType="decimal-pad"
            placeholder={s.numberPlaceholder}
            value={typeof value === 'string' ? value : ''}
            onChangeText={onChange}
            onBlur={onBlur}
            style={[inputStyle, { fontSize }]}
          />
          {field.unit ? <AppText variant="body">{field.unit}</AppText> : null}
        </View>
      );
    case 'text':
      return (
        <TextInput
          maxFontSizeMultiplier={maxFontScale}
          accessibilityLabel={a11yLabel}
          value={typeof value === 'string' ? value : ''}
          onChangeText={onChange}
          onBlur={onBlur}
          style={[inputStyle, { fontSize }]}
        />
      );
    case 'select':
      return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {(field.options ?? []).map((opt) => (
            <Choice
              key={opt}
              label={opt}
              a11y={`${a11yLabel} ${opt}`}
              selected={value === opt}
              onPress={() => onChange(nextChoice(value, opt, field.required))}
            />
          ))}
        </View>
      );
    case 'boolean':
      return (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Choice
            label={s.yes}
            a11y={`${a11yLabel} ${s.yes}`}
            selected={value === true}
            onPress={() => onChange(nextChoice(value, true, field.required))}
          />
          <Choice
            label={s.no}
            a11y={`${a11yLabel} ${s.no}`}
            selected={value === false}
            onPress={() => onChange(nextChoice(value, false, field.required))}
          />
        </View>
      );
  }
}

function Choice({
  label,
  a11y,
  selected,
  onPress,
}: {
  label: string;
  a11y: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={a11y}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: MIN_TARGET,
        minWidth: MIN_TARGET,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? lightColors.accent : lightColors.border,
        backgroundColor: selected ? lightColors.accent : lightColors.surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText variant="label" color={selected ? lightColors.onAccent : lightColors.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

const INPUT_FONT_SIZE = 18;

const quickButtonStyle = {
  flexGrow: 1,
  minHeight: MIN_TARGET,
  minWidth: MIN_TARGET,
  paddingHorizontal: space.md,
} as const;

const inputStyle = {
  flex: 1,
  minHeight: MIN_TARGET,
  borderWidth: 1,
  borderColor: lightColors.border,
  borderRadius: radius.md,
  paddingHorizontal: space.md,
  backgroundColor: lightColors.surface,
  color: lightColors.text,
} as const;

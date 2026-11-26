import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { Controller, useForm, type FieldValues } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';
import { buildZodSchema, type ChallengeField } from '@/src/features/challenges';
import { recordStrings } from './strings';

// 동적 입력 폼(REC-R5): 챌린지의 입력 항목(sort_order 순서)으로 zod 스키마를 만들고 react-hook-form이 검증한다.
// 필수 누락·형식 오류는 저장을 막고 항목 옆에 오류를 보여 준다. 숫자 항목의 단위는 라벨과 입력란 옆에 보인다.
// 앱 검증은 편의용이고 DB 트리거가 같은 규칙을 다시 검사한다(REC-R7).

const MIN_TARGET = 48;

export function RecordForm({
  fields,
  nonNegativeKey,
  saving,
  error,
  onSubmit,
  onBack,
}: {
  fields: ChallengeField[];
  nonNegativeKey?: string;
  saving: boolean;
  error: string | null;
  onSubmit: (values: Record<string, unknown>) => void;
  onBack: () => void;
}) {
  const s = recordStrings.form;
  const schema = useMemo(() => buildZodSchema(fields, { nonNegativeKey }), [fields, nonNegativeKey]);
  const { control, handleSubmit } = useForm<FieldValues>({
    resolver: zodResolver(schema),
    defaultValues: {},
  });

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }} keyboardShouldPersistTaps="handled">
        <AppText size={22} weight="bold" accessibilityRole="header">
          {s.title}
        </AppText>
        {fields.length === 0 ? <AppText color={colors.muted}>{s.noFields}</AppText> : null}
        {fields.map((f) => (
          <Controller
            key={f.key}
            control={control}
            name={f.key}
            render={({ field, fieldState }) => (
              <View style={{ gap: 8 }}>
                <AppText weight="bold" nativeID={`label-${f.key}`}>
                  {s.fieldLabel(f.label, f.unit)}
                  {f.required ? ` · ${s.required}` : ''}
                </AppText>
                <FieldInput field={f} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
                {fieldState.error ? (
                  <AppText color={colors.error} accessibilityLiveRegion="polite">
                    {fieldState.error.message}
                  </AppText>
                ) : null}
              </View>
            )}
          />
        ))}
        {error ? (
          <AppText color={colors.error} accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <AppButton
            label={s.back}
            accessibilityLabel={s.backLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={onBack}
            disabled={saving}
            style={{ flex: 1 }}
          />
          <AppButton
            label={s.save}
            accessibilityLabel={s.saveLabel}
            onPress={() => void handleSubmit((values) => onSubmit(values))()}
            disabled={saving}
            style={{ flex: 2 }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function FieldInput({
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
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
          {field.unit ? <AppText>{field.unit}</AppText> : null}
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
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(field.options ?? []).map((opt) => (
            <Choice
              key={opt}
              label={opt}
              a11y={`${a11yLabel} ${opt}`}
              selected={value === opt}
              onPress={() => onChange(opt)}
            />
          ))}
        </View>
      );
    case 'boolean':
      return (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Choice
            label={s.yes}
            a11y={`${a11yLabel} ${s.yes}`}
            selected={value === true}
            onPress={() => onChange(true)}
          />
          <Choice
            label={s.no}
            a11y={`${a11yLabel} ${s.no}`}
            selected={value === false}
            onPress={() => onChange(false)}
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
        paddingHorizontal: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText weight="bold" color={selected ? colors.onPrimary : colors.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

const INPUT_FONT_SIZE = 18;

const inputStyle = {
  flex: 1,
  minHeight: MIN_TARGET,
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: 12,
  paddingHorizontal: 12,
  color: colors.text,
} as const;

import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppButton, AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { control, lightColors, radius, resolveFont, space, touch, typeScale } from '@/src/lib/theme';

import { useReportContent } from './hooks';
import type { ReportSubject } from './report-each';
import { REPORT_DETAIL_MAX, REPORT_REASONS, reportSchema, type ReportReason } from './report-schema';
import { reportStrings as s } from './strings';

// 신고 사유 고르기(SOC-R5). 사유 5종 가운데 하나를 고르고, 기타면 사유를 직접 적는다(200자까지).
// 길게 누르기 메뉴(ContentActionsSheet)의 모달 안에서 메뉴 대신 그린다(모달을 겹쳐 띄우지 않는다).
// 성공하면 hooks.ts가 내 캐시에서 대상을 빼고, 서버(RLS)도 계속 숨긴다. 하루 영상은 그날 클립 전부가 대상이다.
export function ReportSheet({
  target,
  onDone,
  onBack,
}: {
  target: ReportSubject;
  onDone: () => void;
  onBack: () => void;
}) {
  const report = useReportContent(target);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale(); // 큰 글씨 × OS 배율 최종 2.0배 상한(SOC-R8)

  const parsed = reason ? reportSchema.safeParse({ reason, detail }) : null;
  const remaining = REPORT_DETAIL_MAX - Array.from(detail.trim()).length;

  const submit = async () => {
    if (!parsed?.success) return;
    setError(null);
    try {
      await report.mutateAsync(parsed.data);
      onDone();
    } catch {
      setError(s.failed);
    }
  };

  return (
    <View style={styles.root}>
      <AppText variant="heading" accessibilityRole="header">
        {s.title}
      </AppText>
      <View accessibilityRole="radiogroup" style={styles.reasons}>
        {REPORT_REASONS.map((r) => {
          const selected = reason === r.value;
          return (
            <Pressable
              key={r.value}
              accessibilityRole="radio"
              accessibilityLabel={r.label}
              accessibilityState={{ checked: selected }}
              onPress={() => setReason(r.value)}
              style={({ pressed }) => [
                styles.reason,
                selected && styles.reasonSelected,
                pressed && !selected && styles.reasonPressed,
              ]}
            >
              <View style={[styles.radio, selected && styles.radioSelected]}>
                {selected ? <View style={styles.radioDot} /> : null}
              </View>
              <AppText variant="body" weight={selected ? 'bold' : undefined} style={styles.fill}>
                {r.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {reason === 'other' ? (
        <View style={styles.detail}>
          <TextInput
            value={detail}
            onChangeText={setDetail}
            maxFontSizeMultiplier={maxFontScale}
            multiline
            placeholder={s.detailPlaceholder}
            placeholderTextColor={lightColors.textMuted}
            accessibilityLabel={s.detailLabel}
            style={[styles.input, { fontSize: inputSize, ...resolveFont('400') }]}
          />
          <AppText
            variant="caption"
            color={remaining < 0 ? lightColors.danger : lightColors.textMuted}
            accessibilityLabel={s.counterLabel(remaining)}
          >
            {s.counter(remaining)}
          </AppText>
        </View>
      ) : null}
      {error ? (
        <AppText variant="caption" color={lightColors.danger} accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      <View style={styles.actions}>
        <AppButton
          label={report.isPending ? s.sending : s.submit}
          accessibilityLabel={s.submitLabel}
          variant="danger"
          disabled={!parsed?.success || report.isPending}
          onPress={() => void submit()}
        />
        <AppButton label={s.back} accessibilityLabel={s.backLabel} variant="ghost" onPress={onBack} />
      </View>
    </View>
  );
}

const RADIO = space.xl - space.xs; // 20

const styles = StyleSheet.create({
  root: { gap: space.md },
  fill: { flex: 1 },
  reasons: { gap: space.sm },
  reason: {
    minHeight: touch.min + space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: lightColors.border,
    backgroundColor: lightColors.surface,
  },
  reasonSelected: { borderWidth: 2, borderColor: lightColors.accent, backgroundColor: lightColors.accentSoft },
  reasonPressed: { backgroundColor: lightColors.surfaceMuted },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: lightColors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: lightColors.accent },
  radioDot: { width: space.sm, height: space.sm, borderRadius: radius.pill, backgroundColor: lightColors.accent },
  detail: { gap: space.xs },
  input: {
    minHeight: control.buttonHeight,
    maxHeight: 140,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: lightColors.border,
    backgroundColor: lightColors.surfaceMuted,
    color: lightColors.text,
  },
  actions: { gap: space.sm },
});

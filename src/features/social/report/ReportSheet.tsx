import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';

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
  const inputSize = useFontSize(16);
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
    <View style={{ gap: 12 }}>
      <AppText size={20} weight="bold" accessibilityRole="header">
        {s.title}
      </AppText>
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {REPORT_REASONS.map((r) => {
          const selected = reason === r.value;
          return (
            <Pressable
              key={r.value}
              accessibilityRole="radio"
              accessibilityLabel={r.label}
              accessibilityState={{ checked: selected }}
              onPress={() => setReason(r.value)}
              style={{
                minHeight: 48,
                justifyContent: 'center',
                paddingHorizontal: 16,
                borderRadius: 12,
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? colors.primary : colors.border,
              }}
            >
              <AppText weight={selected ? 'bold' : undefined}>{r.label}</AppText>
            </Pressable>
          );
        })}
      </View>
      {reason === 'other' ? (
        <View style={{ gap: 4 }}>
          <TextInput
            value={detail}
            onChangeText={setDetail}
            maxFontSizeMultiplier={maxFontScale}
            multiline
            placeholder={s.detailPlaceholder}
            accessibilityLabel={s.detailLabel}
            style={{
              minHeight: 56,
              maxHeight: 140,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 12,
              padding: 12,
              fontSize: inputSize,
              color: colors.text,
            }}
          />
          <AppText
            size={14}
            color={remaining < 0 ? colors.error : colors.muted}
            accessibilityLabel={s.counterLabel(remaining)}
          >
            {s.counter(remaining)}
          </AppText>
        </View>
      ) : null}
      {error ? (
        <AppText size={14} color={colors.error} accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <AppButton
          label={report.isPending ? s.sending : s.submit}
          accessibilityLabel={s.submitLabel}
          background={colors.error}
          disabled={!parsed?.success || report.isPending}
          onPress={() => void submit()}
        />
        <AppButton
          label={s.back}
          accessibilityLabel={s.backLabel}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          onPress={onBack}
        />
      </View>
    </View>
  );
}

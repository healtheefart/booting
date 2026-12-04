import { StyleSheet, View } from 'react-native';
import { AppButton, AppText } from '@/components/ui';
import type { ChallengeField } from '@/src/features/challenges';
import { captionParts } from '@/src/features/reel';
import { space, touch } from '@/src/lib/theme';
import { MemoEditor } from './memo-editor';
import { RecordForm } from './record-form';
import { RecordPreview } from './record-preview';
import { recordStrings } from './strings';

// 녹화가 끝난 뒤 한 화면(REC-R4·R5·R18, #207 P-4): 머리말(제목·닫기) → 반복 재생 영상(누르면 메모) → 입력 폼 → [다시 찍기]·[저장].
// 상태는 화면이 review-flow로 들고 여기는 그리기만 한다. 닫기는 화면의 뒤로 가기 가로채기(새로 찍을지 묻기)로 간다.
export function RecordReview({
  uri,
  capturedAt,
  fields,
  nonNegativeKey,
  memo,
  memoOpen,
  saving,
  error,
  onSubmit,
  onRetake,
  onClose,
  onOpenMemo,
  onSaveMemo,
  onCancelMemo,
  initialValues,
}: {
  uri: string;
  /** 촬영 시각(ISO). 미리보기 글자판의 시각 */
  capturedAt: string;
  fields: ChallengeField[];
  nonNegativeKey?: string;
  memo: string | null;
  memoOpen: boolean;
  saving: boolean;
  error: string | null;
  onSubmit: (values: Record<string, unknown>) => void;
  onRetake: () => void;
  onClose: () => void;
  onOpenMemo: () => void;
  onSaveMemo: (memo: string) => void;
  onCancelMemo: () => void;
  /** 지난 입력값으로 미리 채운 처음 값(REC-R19). */
  initialValues?: Record<string, unknown>;
}) {
  const s = recordStrings;
  return (
    <>
      <RecordForm
        fields={fields}
        nonNegativeKey={nonNegativeKey}
        saving={saving}
        error={error}
        onSubmit={onSubmit}
        onRetake={onRetake}
        defaultValues={initialValues}
        // 메모·입력값을 고치면 미리보기 글자판이 바로 바뀌도록 지금 값을 받아 그린다(REC-R4).
        top={(values) => (
          <View style={styles.top}>
            <View style={styles.titleRow}>
              <AppText variant="title" accessibilityRole="header" style={styles.flexShrink}>
                {s.form.title}
              </AppText>
              <AppButton
                label={s.common.close}
                accessibilityLabel={s.common.closeLabel}
                variant="ghost"
                icon="close"
                onPress={onClose}
                disabled={saving}
                style={styles.closeButton}
              />
            </View>
            <RecordPreview
              uri={uri}
              memo={memo}
              caption={captionParts({ captured_at: capturedAt, values, memo }, fields)}
              onPress={onOpenMemo}
              saving={saving}
            />
          </View>
        )}
      />
      {memoOpen ? <MemoEditor initial={memo ?? ''} onSave={onSaveMemo} onCancel={onCancelMemo} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  top: { gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  flexShrink: { flexShrink: 1 },
  closeButton: { minHeight: touch.min, paddingHorizontal: space.sm },
});

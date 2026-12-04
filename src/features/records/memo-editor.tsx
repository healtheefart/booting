import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { AppButton, AppText, AppTextInput } from '@/components/ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cameraColors, lightColors, radius, space } from '@/src/lib/theme';
import { RECORD_MEMO_MAX_LENGTH } from './build-job';
import { limitMemoInput, memoLength } from './review-flow';
import { recordStrings } from './strings';

// 영상 위 메모 창(REC-R18): 같은 화면 위에 뜨는 창. 선택 입력이고 40자(코드 포인트)를 넘게 쓰지 못한다.
// 앞뒤 공백 지우기·빈 메모 처리는 저장 때(review-flow, build-job) 한다. Android 뒤로 키는 창만 닫는다.
export function MemoEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (memo: string) => void;
  onCancel: () => void;
}) {
  const s = recordStrings.memo;
  const [draft, setDraft] = useState(initial);
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.backdrop} behavior="padding" automaticOffset>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <AppText variant="heading" accessibilityRole="header">
            {s.title}
          </AppText>
          <AppText variant="body" color={lightColors.textMuted}>
            {s.hint}
          </AppText>
          <AppTextInput
            label={s.label}
            value={draft}
            onChangeText={(text) => setDraft(limitMemoInput(text))}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => onSave(draft)}
          />
          <AppText variant="caption" color={lightColors.textMuted} style={styles.count}>
            {s.count(memoLength(draft), RECORD_MEMO_MAX_LENGTH)}
          </AppText>
          <View style={styles.actions}>
            <AppButton
              label={s.cancel}
              accessibilityLabel={s.cancelLabel}
              variant="secondary"
              onPress={onCancel}
              style={styles.secondary}
            />
            <AppButton
              label={s.save}
              accessibilityLabel={s.saveLabel}
              icon="check"
              onPress={() => onSave(draft)}
              style={styles.primary}
            />
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: cameraColors.scrim },
  sheet: {
    gap: space.md,
    padding: space.screen,
    paddingBottom: space.xl,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: lightColors.background,
  },
  count: { alignSelf: 'flex-end' },
  actions: { flexDirection: 'row', gap: space.md },
  secondary: { flex: 1 },
  primary: { flex: 2 },
});

import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { cameraColors, lightColors, radius, resolveFont, space, touch, typeScale } from '@/src/lib/theme';

import { canSendDraft, emptyDraft, submitNote, toggleAll, togglePick, type NoteDraft } from './composer-logic';
import { isNoteTooLong } from './schema';
import type { NoteSendResult } from './send';
import { noteStrings as s } from './strings';

// 쪽지 작성 창(NOTE-R1, R3, R9). 채팅 화면 위에 뜨는 창이다(끝나면 돌아오는 흐름).
// 그룹 방은 받는 사람을 [전체] 또는 여러 명으로 고른다(고르지 않으면 보내기 꺼짐, 전체는 null). 1대1 방은 고르기 없이 상대(null).
// 50자를 넘으면 안내하고 보내기를 끈다. 빠진 사람이 있으면 창을 닫지 않고 이름과 이유를 보인다. 판정은 send_note가 다시 한다.
// 열 때마다 새로 그린다(닫으면 부모가 이 창을 뺀다).
export function NoteComposer({
  direct,
  members,
  nameOf,
  onSend,
  onClose,
  errorText,
}: {
  /** 1대1 방이면 받는 사람 고르기가 없다 */
  direct: boolean;
  /** 고를 수 있는 사람(나·나간 사람 제외한 현재 멤버). 1대1 방에서는 쓰지 않는다 */
  members: readonly { id: string; name: string }[];
  /** 빠진 사람 이름 */
  nameOf: (userId: string) => string;
  onSend: (body: string, recipientIds: string[] | null) => Promise<NoteSendResult>;
  onClose: () => void;
  /** 보내기 오류 → 문구. 없으면 쪽지 공용 문구(sendFailed) */
  errorText?: (e: unknown) => string;
}) {
  const [draft, setDraft] = useState<NoteDraft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ notice: string[]; done: boolean } | null>(null);
  const fontSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale();
  const tooLong = isNoteTooLong(draft.text);
  const done = result?.done ?? false;
  const canSend = !busy && !done && canSendDraft(draft, direct);

  const submit = async () => {
    if (!canSend) return;
    setBusy(true);
    setResult(null);
    const r = await submitNote(draft, direct, onSend, nameOf, errorText);
    setBusy(false);
    if (r.close) onClose();
    else setResult({ notice: r.notice, done: r.done });
  };

  const option = (key: string, label: string, checked: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      disabled={done}
      onPress={onPress}
      style={styles.option}
    >
      <View style={[styles.box, checked ? styles.boxOn : null]} />
      <AppText variant="body" style={styles.shrink}>
        {label}
      </AppText>
    </Pressable>
  );

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior="padding">
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <AppText variant="heading" accessibilityRole="header">
            {s.title}
          </AppText>
          <TextInput
            maxFontSizeMultiplier={maxFontScale}
            value={draft.text}
            onChangeText={(text) => setDraft((d) => ({ ...d, text }))}
            multiline
            editable={!done}
            placeholder={s.placeholder}
            placeholderTextColor={lightColors.textMuted}
            accessibilityLabel={s.placeholder}
            style={[styles.input, { fontSize, ...resolveFont('400') }]}
          />
          {tooLong ? (
            <AppText variant="caption" color={lightColors.danger} accessibilityRole="alert">
              {s.tooLong}
            </AppText>
          ) : null}
          {direct ? null : (
            <View style={styles.recipients}>
              <AppText variant="label">{s.recipients}</AppText>
              <ScrollView style={styles.list}>
                {option('all', s.all, draft.all, () => setDraft(toggleAll))}
                {members.map((m) =>
                  option(m.id, m.name, draft.picked.includes(m.id), () => setDraft((d) => togglePick(d, m.id))),
                )}
              </ScrollView>
            </View>
          )}
          {result
            ? result.notice.map((line) => (
                <AppText key={line} variant="caption" color={lightColors.danger} accessibilityRole="alert">
                  {line}
                </AppText>
              ))
            : null}
          <View style={styles.actions}>
            <AppButton
              label={s.close}
              accessibilityLabel={s.close}
              variant="secondary"
              onPress={onClose}
              style={styles.secondary}
            />
            <AppButton
              label={s.send}
              accessibilityLabel={s.buttonLabel}
              disabled={!canSend}
              onPress={() => void submit()}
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
    maxHeight: '90%',
  },
  input: {
    minHeight: 48,
    maxHeight: 160,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: lightColors.surfaceMuted,
    color: lightColors.text,
  },
  recipients: { gap: space.xs, flexShrink: 1 },
  list: { flexGrow: 0 },
  option: { minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: space.md },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: lightColors.border,
    backgroundColor: lightColors.surface,
  },
  boxOn: { borderColor: lightColors.accent, backgroundColor: lightColors.accent },
  shrink: { flexShrink: 1 },
  actions: { flexDirection: 'row', gap: space.md },
  secondary: { flex: 1 },
  primary: { flex: 2 },
});

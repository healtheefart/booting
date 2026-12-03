import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppText } from '@/components/ui';
import { cameraColors, lightColors, radius, shadow, space } from '@/src/lib/theme';

import { useToggleMessageReaction } from './hooks';
import { summaryForDisplay, type MessageSocial } from './message-batch';
import { ReactionChip } from './ReactionChip';
import type { ReactionKind } from './reactions';
import { socialStrings as s } from './strings';

// 메시지 하나에 반응 남기기 시트(SOC-R1). 6종 전체와 [댓글 보기]. 모달이라 화면 깊이에 세지 않는다.
export function MessageReactionSheet({
  messageId,
  me,
  batchKey,
  data,
  visible,
  onOpenComments,
  onClose,
}: {
  messageId: string;
  me: string;
  batchKey: readonly unknown[];
  data: MessageSocial | undefined;
  visible: boolean;
  onOpenComments: () => void;
  onClose: () => void;
}) {
  const toggle = useToggleMessageReaction(batchKey, messageId, me);
  const [notice, setNotice] = useState<string | null>(null);
  const summary = summaryForDisplay(data, messageId, me);

  const press = async (kind: ReactionKind) => {
    setNotice(null);
    const result = await toggle.mutateAsync(kind);
    if (!result.ok) setNotice(result.message);
  };
  const close = () => {
    setNotice(null);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <AppText variant="heading" accessibilityRole="header">
            {s.reactionSheetTitle}
          </AppText>
          <View style={styles.reactions}>
            {summary.map((r) => (
              <ReactionChip
                key={r.kind}
                size="large"
                emoji={r.emoji}
                count={r.count}
                mine={r.mine}
                accessibilityLabel={s.reactionLabel(r.label, r.count, r.mine)}
                onPress={() => void press(r.kind)}
              />
            ))}
          </View>
          {notice ? (
            <AppText variant="caption" color={lightColors.danger} accessibilityLiveRegion="polite">
              {notice}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            <AppButton
              label={s.close}
              accessibilityLabel={s.reactionSheetCloseLabel}
              variant="ghost"
              onPress={close}
              style={styles.action}
            />
            <AppButton
              label={s.actionComments}
              accessibilityLabel={s.actionComments}
              variant="secondary"
              icon="chat"
              onPress={() => {
                close();
                onOpenComments();
              }}
              style={styles.action}
            />
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: cameraColors.scrim },
  sheet: {
    gap: space.lg,
    padding: space.screen,
    paddingBottom: space.xl,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: lightColors.surface,
    ...shadow.raised,
  },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.md },
  action: { flex: 1 },
});

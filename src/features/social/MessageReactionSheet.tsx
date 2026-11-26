import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppText, colors } from '@/components/ui';

import { useToggleMessageReaction } from './hooks';
import { messageSummaryOf, type MessageSocial } from './message-batch';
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
  const summary = messageSummaryOf(data, messageId, me) ?? [];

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
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <SafeAreaView style={{ backgroundColor: colors.bg, padding: 16, gap: 12 }}>
          <AppText size={20} weight="bold" accessibilityRole="header">
            {s.reactionSheetTitle}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {summary.map((r) => (
              <Pressable
                key={r.kind}
                accessibilityRole="button"
                accessibilityLabel={s.reactionLabel(r.label, r.count, r.mine)}
                accessibilityState={{ selected: r.mine }}
                onPress={() => void press(r.kind)}
                style={{
                  minWidth: 56,
                  minHeight: 56,
                  paddingHorizontal: 10,
                  borderRadius: 28,
                  borderWidth: r.mine ? 2 : 1,
                  borderColor: r.mine ? colors.primary : colors.border,
                  backgroundColor: colors.bg,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                }}
              >
                <AppText size={24}>{r.emoji}</AppText>
                {r.count > 0 ? (
                  <AppText size={14} weight="bold" color={r.mine ? colors.primary : colors.muted}>
                    {r.count}
                  </AppText>
                ) : null}
              </Pressable>
            ))}
          </View>
          {notice ? (
            <AppText size={14} color={colors.error} accessibilityLiveRegion="polite">
              {notice}
            </AppText>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <AppButton
              label={s.actionComments}
              accessibilityLabel={s.actionComments}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.border}
              onPress={() => {
                close();
                onOpenComments();
              }}
            />
            <AppButton
              label={s.close}
              accessibilityLabel={s.reactionSheetCloseLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.border}
              onPress={close}
            />
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

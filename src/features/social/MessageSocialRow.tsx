import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import { useToggleMessageReaction } from './hooks';
import type { ReactionKind, ReactionSummary } from './reactions';
import { socialStrings as s } from './strings';

// 채팅 메시지 아래 한 줄(SOC-R1, R2). 개수가 1 이상인 리액션만 작은 칩(누르면 토글), 댓글이 있으면 댓글 칩, 그리고 항상 보이는 [반응] 버튼.
// 6종 전체 선택과 댓글 목록은 시트(모달)로 연다. 데이터는 목록 한 곳이 묶음으로 읽어 내려 준다(메시지마다 읽지 않는다).
const chip = {
  minHeight: 44,
  minWidth: 44,
  paddingHorizontal: 10,
  borderRadius: 22,
  borderColor: colors.border,
  backgroundColor: colors.bg,
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  gap: 4,
};

export function MessageSocialRow({
  messageId,
  me,
  batchKey,
  summary,
  commentCount,
  align,
  onOpenReactions,
  onOpenComments,
}: {
  messageId: string;
  me: string;
  batchKey: readonly unknown[];
  summary: ReactionSummary[] | undefined;
  commentCount: number;
  align: 'flex-start' | 'flex-end' | 'center';
  onOpenReactions: () => void;
  onOpenComments: () => void;
}) {
  const toggle = useToggleMessageReaction(batchKey, messageId, me);
  const [notice, setNotice] = useState<string | null>(null);

  const press = async (kind: ReactionKind) => {
    setNotice(null);
    const result = await toggle.mutateAsync(kind);
    if (!result.ok) setNotice(result.message);
  };

  const shown = (summary ?? []).filter((r) => r.count > 0);
  return (
    <View style={{ alignItems: align, gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: align }}>
        {shown.map((r) => (
          <Pressable
            key={r.kind}
            accessibilityRole="button"
            accessibilityLabel={s.chipLabel(r.label, r.count, r.mine)}
            accessibilityState={{ selected: r.mine }}
            onPress={() => void press(r.kind)}
            style={[chip, { borderWidth: r.mine ? 2 : 1, borderColor: r.mine ? colors.primary : colors.border }]}
          >
            <AppText size={16}>{r.emoji}</AppText>
            <AppText size={13} weight="bold" color={r.mine ? colors.primary : colors.muted}>
              {r.count}
            </AppText>
          </Pressable>
        ))}
        {commentCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.commentChipLabel(commentCount)}
            onPress={onOpenComments}
            style={[chip, { borderWidth: 1 }]}
          >
            <AppText size={13} weight="bold" color={colors.primary}>
              {s.commentChip(commentCount)}
            </AppText>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={s.messageReactionsOpenLabel}
          onPress={onOpenReactions}
          style={[chip, { borderWidth: 1 }]}
        >
          <AppText size={13} weight="bold" color={colors.primary}>
            {s.messageReactionsOpen}
          </AppText>
        </Pressable>
      </View>
      {notice ? (
        <AppText size={13} color={colors.error} accessibilityLiveRegion="polite">
          {notice}
        </AppText>
      ) : null}
    </View>
  );
}

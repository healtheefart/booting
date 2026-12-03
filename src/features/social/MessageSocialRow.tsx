import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { lightColors, space } from '@/src/lib/theme';

import { useToggleMessageReaction } from './hooks';
import { ReactionChip, SocialChip } from './ReactionChip';
import type { ReactionKind, ReactionSummary } from './reactions';
import { socialStrings as s } from './strings';

// 채팅 메시지 아래 한 줄(SOC-R1, R2). 개수가 1 이상인 리액션만 작은 칩(누르면 토글), 댓글이 있으면 댓글 칩, 그리고 항상 보이는 [반응] 버튼.
// 6종 전체 선택과 댓글 목록은 시트(모달)로 연다. 데이터는 목록 한 곳이 묶음으로 읽어 내려 준다(메시지마다 읽지 않는다).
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
    <View style={[styles.root, { alignItems: align }]}>
      <View style={[styles.row, { justifyContent: align }]}>
        {shown.map((r) => (
          <ReactionChip
            key={r.kind}
            size="small"
            emoji={r.emoji}
            count={r.count}
            mine={r.mine}
            accessibilityLabel={s.chipLabel(r.label, r.count, r.mine)}
            onPress={() => void press(r.kind)}
          />
        ))}
        {commentCount > 0 ? (
          <SocialChip
            icon="chat"
            label={s.commentChip(commentCount)}
            accessibilityLabel={s.commentChipLabel(commentCount)}
            onPress={onOpenComments}
          />
        ) : null}
        <SocialChip
          icon="add"
          label={s.messageReactionsOpen}
          accessibilityLabel={s.messageReactionsOpenLabel}
          onPress={onOpenReactions}
        />
      </View>
      {notice ? (
        <AppText variant="caption" color={lightColors.danger} accessibilityLiveRegion="polite">
          {notice}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});

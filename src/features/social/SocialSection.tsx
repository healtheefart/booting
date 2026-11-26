import { useState } from 'react';
import { View } from 'react-native';

import { AppButton, colors } from '@/components/ui';

import { CommentSheet } from './CommentSheet';
import { useComments, useIsMember } from './hooks';
import { ReactionBar } from './ReactionBar';
import { socialStrings as s } from './strings';
import type { SocialTarget } from './target';

// 리액션 바와 댓글 열기 버튼 묶음. 내가 그 그룹의 현재 멤버가 아니면(나간 그룹) 아무것도 그리지 않는다(SOC-R4).
// 다른 대상(채팅 메시지 등)에도 `target`만 바꿔 붙일 수 있다. 멤버 확인용 challengeId는 대상이 속한 챌린지다.
export function SocialSection({
  target,
  challengeId,
  me,
}: {
  target: SocialTarget;
  challengeId: string;
  me: string | null;
}) {
  const member = useIsMember(challengeId, me);
  const comments = useComments(target, member.data === true);
  const [open, setOpen] = useState(false);

  if (me === null || member.data !== true) return null;
  const count = comments.data ? comments.data.length : null;

  return (
    <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
      <ReactionBar target={target} me={me} />
      <View style={{ flexDirection: 'row' }}>
        <AppButton
          label={s.openComments(count)}
          accessibilityLabel={s.openCommentsLabel(count)}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          onPress={() => setOpen(true)}
        />
      </View>
      <CommentSheet target={target} me={me} visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

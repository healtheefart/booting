import { StyleSheet, View } from 'react-native';

import { space } from '@/src/lib/theme';

import { useIsMember } from './hooks';
import { ReactionBar } from './ReactionBar';
import type { SocialTarget } from './target';

// 리액션 바. 내가 그 그룹의 현재 멤버가 아니면(나간 그룹) 아무것도 그리지 않는다(SOC-R4).
// 다른 대상(채팅 메시지 등)에도 `target`만 바꿔 붙일 수 있다. 멤버 확인용 challengeId는 대상이 속한 챌린지다.
// 구분선 상자 대신 여백으로 묶는다(R-12).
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

  if (me === null || member.data !== true) return null;

  return (
    <View style={styles.root}>
      <ReactionBar target={target} me={me} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: space.screen, paddingVertical: space.md, gap: space.md },
});

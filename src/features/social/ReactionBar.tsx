import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { lightColors, space } from '@/src/lib/theme';

import { useReactions, useToggleReaction } from './hooks';
import { ReactionChip } from './ReactionChip';
import { socialStrings as s } from './strings';
import type { SocialTarget } from './target';

// 리액션 6종(SOC-R1). 누르는 즉시 반영하고, 실패하면 되돌린 뒤 문구를 보여 준다. 로직은 flow.ts.
export function ReactionBar({ target, me }: { target: SocialTarget; me: string }) {
  const query = useReactions(target, me);
  const toggle = useToggleReaction(target);
  const [notice, setNotice] = useState<string | null>(null);

  if (!query.data) return null;

  const press = async (kind: (typeof query.data)[number]['kind']) => {
    setNotice(null);
    const result = await toggle.mutateAsync(kind);
    if (!result.ok) setNotice(result.message);
  };

  return (
    <View style={styles.root}>
      <View accessibilityRole="toolbar" accessibilityLabel={s.reactionsGroupLabel} style={styles.row}>
        {query.data.map((r) => (
          <ReactionChip
            key={r.kind}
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});

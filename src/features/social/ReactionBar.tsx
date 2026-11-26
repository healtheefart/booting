import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import { useReactions, useToggleReaction } from './hooks';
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
    <View style={{ gap: 4 }}>
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={s.reactionsGroupLabel}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
      >
        {query.data.map((r) => (
          <Pressable
            key={r.kind}
            accessibilityRole="button"
            accessibilityLabel={s.reactionLabel(r.label, r.count, r.mine)}
            accessibilityState={{ selected: r.mine }}
            onPress={() => void press(r.kind)}
            style={{
              minWidth: 48,
              minHeight: 48,
              paddingHorizontal: 10,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: r.mine ? colors.primary : colors.border,
              backgroundColor: r.mine ? '#E8F0FE' : colors.bg,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <AppText size={20}>{r.emoji}</AppText>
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
    </View>
  );
}

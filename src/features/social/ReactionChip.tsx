import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui';
import { control, lightColors, radius, space, touch } from '@/src/lib/theme';

// 리액션 바·메시지 한 줄·반응 시트가 함께 쓰는 알약 칩(SOC-R1, R2). 훅이 없는 모양 조각이다.
// 내가 누른 리액션은 accentSoft 면과 accent 테두리로, 색만이 아니라 테두리 굵기로도 구분한다(selected 상태도 읽어 준다).
// 칩은 테두리 상자 대신 면 색(surfaceMuted)으로 구분하고, 터치 영역은 44pt 이상이다.
// 글자·아이콘 색은 대비 목록(textPairs) 안 조합만 쓴다: surfaceMuted 위에는 text·textMuted, accentSoft 위에는 accent.

/** 리액션 하나. 개수가 1 이상일 때만 숫자를 보인다. 이모지는 사용자 콘텐츠가 아니라 리액션 종류라 레이블이 대신 읽는다. */
export function ReactionChip({
  emoji,
  count,
  mine,
  accessibilityLabel,
  size = 'regular',
  onPress,
}: {
  emoji: string;
  count: number;
  mine: boolean;
  accessibilityLabel: string;
  /** small은 채팅 메시지 아래 한 줄, large는 반응 시트 */
  size?: 'small' | 'regular' | 'large';
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: mine }}
      onPress={onPress}
      style={[styles.chip, size === 'large' && styles.large, mine ? styles.mine : styles.notMine]}
    >
      <AppText style={size === 'small' ? styles.emojiSmall : size === 'large' ? styles.emojiLarge : styles.emoji}>
        {emoji}
      </AppText>
      {count > 0 ? (
        <AppText variant="caption" weight="bold" color={mine ? lightColors.accent : lightColors.textMuted}>
          {count}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** 글자 칩(댓글 수, [반응]). 아이콘은 장식이고 레이블이 읽는다. */
export function SocialChip({
  label,
  accessibilityLabel,
  icon,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  icon?: IconName;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.chip, styles.notMine]}
    >
      {icon ? <Icon name={icon} size={space.lg} color={lightColors.text} /> : null}
      <AppText variant="caption" weight="bold" color={lightColors.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

// 이모지 크기는 칩 높이에 맞춰 고정한다(글씨 배율은 AppText가 상한까지만 적용).
const EMOJI = { small: 16, regular: 20, large: 24 } as const;

const styles = StyleSheet.create({
  chip: {
    minWidth: touch.min,
    minHeight: touch.min,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  large: { minWidth: control.buttonHeight, minHeight: control.buttonHeight },
  mine: { backgroundColor: lightColors.accentSoft, borderColor: lightColors.accent },
  notMine: { backgroundColor: lightColors.surfaceMuted, borderColor: 'transparent' },
  emojiSmall: { fontSize: EMOJI.small, lineHeight: EMOJI.small + space.xs },
  emoji: { fontSize: EMOJI.regular, lineHeight: EMOJI.regular + space.xs },
  emojiLarge: { fontSize: EMOJI.large, lineHeight: EMOJI.large + space.sm },
});

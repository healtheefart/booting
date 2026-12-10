// 이모지 글꼴(Android 8.1 이하)을 따로 줘야 해서 AppText 대신 Text를 쓴다(icon-title.tsx와 같은 까닭).
// eslint-disable-next-line no-restricted-imports
import { Platform, StyleSheet, Text, View } from 'react-native';

import { lightColors, radius } from '@/src/lib/theme';

import { emojiFontFamily } from './emoji-font';

const SIZE = 48;

/**
 * 챌린지 아이콘 칸: 옅은 파랑(tintBlue) 둥근 칸 안에 이모지 하나(CHL-R14). 장식이라 화면 낭독기에서 숨기고,
 * 제목·카드 레이블이 읽힌다. 아이콘이 없으면 아무것도 그리지 않는다.
 * 이모지는 글자 크기 배율과 상관없이 칸에 맞춘다(칸 밖으로 넘치지 않게 OS 배율을 따르지 않는다).
 * `onTint`면 옅은 파랑 면(TintPanel) 위에 놓이므로 칸이 면에 묻히지 않게 흰 바탕(surface)으로 그린다.
 */
export function ChallengeIconBadge({ icon, onTint }: { icon: string | null; onTint?: boolean }) {
  if (!icon) return null;
  const fontFamily = emojiFontFamily(Platform.OS, Platform.Version);
  return (
    <View
      testID="challenge-icon-badge"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.badge, onTint && styles.onTint]}
    >
      <Text allowFontScaling={false} style={[styles.emoji, fontFamily ? { fontFamily } : null]}>
        {icon}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: SIZE,
    height: SIZE,
    borderRadius: radius.lg,
    backgroundColor: lightColors.tintBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onTint: { backgroundColor: lightColors.surface },
  emoji: { fontSize: 26, lineHeight: 32, textAlign: 'center' },
});

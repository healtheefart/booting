import { Pressable, StyleSheet } from 'react-native';
import { Icon } from '@/components/icon';
import { lightColors, radius, touch } from '@/src/lib/theme';

// 화면 머리 왼쪽 위 뒤로 버튼(C-003, R-01). 보이는 글자 없이 back 아이콘만 두고 접근성 레이블을 따로 받는다.
export function BackButton({ accessibilityLabel, onPress }: { accessibilityLabel: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={styles.button}
    >
      <Icon name="back" color={lightColors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: touch.min,
    minWidth: touch.min,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

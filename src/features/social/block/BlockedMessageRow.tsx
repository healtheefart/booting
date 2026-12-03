import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { lightColors, radius, space } from '@/src/lib/theme';

import { blockStrings as s } from './strings';

// 차단한 사람의 채팅 메시지를 접은 행(SOC-R12). 눌러도 펼쳐지지 않고, 리액션·댓글 진입점도 없다.
export function BlockedMessageRow({ align }: { align: 'flex-start' | 'center' }) {
  return (
    <View accessible accessibilityLabel={s.blockedMessage} style={{ alignItems: align }}>
      <View style={styles.bubble}>
        <AppText variant="caption" color={lightColors.textMuted}>
          {s.blockedMessage}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: lightColors.border,
    backgroundColor: lightColors.surfaceMuted,
  },
});

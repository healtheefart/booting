import { View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import { blockStrings as s } from './strings';

// 차단한 사람의 채팅 메시지를 접은 행(SOC-R12). 눌러도 펼쳐지지 않고, 리액션·댓글 진입점도 없다.
export function BlockedMessageRow({ align }: { align: 'flex-start' | 'center' }) {
  return (
    <View accessible accessibilityLabel={s.blockedMessage} style={{ alignItems: align }}>
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 16,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: colors.border,
        }}
      >
        <AppText size={14} color={colors.muted}>
          {s.blockedMessage}
        </AppText>
      </View>
    </View>
  );
}

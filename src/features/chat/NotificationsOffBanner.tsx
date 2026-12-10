import { Linking, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppButton, AppText, useCompactText } from '@/components/ui';
import { useNotificationPermission } from '@/src/lib/push';
import { lightColors, radius, space } from '@/src/lib/theme';

import { chatStrings as s } from './strings';

// OS 알림 권한이 꺼져 있으면 안내와 OS 설정으로 가는 버튼(CHAT-R10). 그룹 홈과 설정에 둔다.
// 앱은 권한을 대신 켤 수 없어서 안내만 한다. 설정에서 켜고 돌아오면(앱이 앞으로 옴) 사라진다.
// 큰 글씨(최종 배율 1.5 이상)에서는 채팅 위쪽을 덜 차지하게 아이콘·짧은 문구·[설정 열기]를 한 줄로 두고,
// 화면 읽기는 전체 문구를 읽는다(#307, CHAT-R10 큰 글씨 예외).
export function NotificationsOffBanner() {
  const status = useNotificationPermission();
  const compact = useCompactText();
  if (status !== 'denied') return null;
  const button = (
    <AppButton
      variant="secondary"
      label={s.openSettings}
      accessibilityLabel={s.openSettingsLabel}
      onPress={() => void Linking.openSettings()}
    />
  );
  if (compact) {
    return (
      <View accessibilityRole="alert" style={[styles.card, styles.compact]}>
        <Icon name="notifications" color={lightColors.danger} />
        <AppText variant="body" numberOfLines={1} accessibilityLabel={s.notificationsOff} style={styles.text}>
          {s.notificationsOffShort}
        </AppText>
        {button}
      </View>
    );
  }
  return (
    <View accessibilityRole="alert" style={styles.card}>
      <View style={styles.row}>
        <Icon name="notifications" color={lightColors.danger} />
        <AppText variant="body" style={styles.text}>
          {s.notificationsOff}
        </AppText>
      </View>
      {button}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    // 알림이 꺼진 것은 위험 안내라 흰 카드와 구별되게 danger 테두리를 둔다
    borderColor: lightColors.danger,
    backgroundColor: lightColors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  compact: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  text: { flex: 1 },
});

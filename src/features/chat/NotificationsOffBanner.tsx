import { Linking, View } from 'react-native';

import { AppButton, AppText, colors } from '@/components/ui';
import { useNotificationPermission } from '@/src/lib/push';

import { chatStrings as s } from './strings';

// OS 알림 권한이 꺼져 있으면 안내와 OS 설정으로 가는 버튼(CHAT-R10). 그룹 홈과 설정에 둔다.
// 앱은 권한을 대신 켤 수 없어서 안내만 한다. 설정에서 켜고 돌아오면(앱이 앞으로 옴) 사라진다.
export function NotificationsOffBanner() {
  const status = useNotificationPermission();
  if (status !== 'denied') return null;
  return (
    <View
      accessibilityRole="alert"
      style={{
        gap: 8,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.error,
        backgroundColor: colors.bg,
      }}
    >
      <AppText>{s.notificationsOff}</AppText>
      <AppButton
        label={s.openSettings}
        accessibilityLabel={s.openSettingsLabel}
        background={colors.bg}
        textColor={colors.primary}
        borderColor={colors.primary}
        onPress={() => void Linking.openSettings()}
      />
    </View>
  );
}

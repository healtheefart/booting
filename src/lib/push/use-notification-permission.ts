import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import type { PermissionStatus } from './register';

/**
 * OS 알림 권한(CHAT-R10 안내 배너용). 처음과 앱이 앞으로 올 때 다시 읽는다(설정에서 켜고 돌아온 경우).
 * 아직 모르면 null.
 */
export function useNotificationPermission(): PermissionStatus | null {
  const [status, setStatus] = useState<PermissionStatus | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () => {
      Notifications.getPermissionsAsync().then(
        (r) => {
          if (alive) setStatus(r.status === 'granted' ? 'granted' : r.status === 'denied' ? 'denied' : 'undetermined');
        },
        () => {
          // 읽지 못하면 배너를 띄우지 않는다(모르는 상태로 둔다)
          if (alive) setStatus(null);
        },
      );
    };
    read();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return status;
}

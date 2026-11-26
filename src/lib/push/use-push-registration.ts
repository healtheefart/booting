import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { getSupabase } from '@/src/lib/supabase';

import { pushTokenStore } from './device-token';
import { pushPlatform, runPushRegistration, type PermissionStatus, type PushRegistrationResult } from './register';
import { registerPushToken } from './token-store';

const toStatus = (r: { status: string }): PermissionStatus =>
  r.status === 'granted' ? 'granted' : r.status === 'denied' ? 'denied' : 'undetermined';

/** EAS 프로젝트 id(app.json `extra.eas.projectId`). 아직 없으면 등록을 건너뛴다. */
export function easProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const id = extra?.eas?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/**
 * 로그인(온보딩 끝)한 동안 이 기기 푸시 토큰을 등록한다(AUTH-R7). 앱 시작마다 저장값과 비교한다.
 * 권한을 거부했으면 앱이 앞으로 올 때 다시 확인한다(설정에서 켜고 돌아온 경우). 폴링하지 않는다.
 */
export function usePushRegistration(userId: string | null): void {
  useEffect(() => {
    if (userId === null) return;
    let last: PushRegistrationResult | 'failed' | null = null;
    let running = false;
    const run = () => {
      if (running) return;
      running = true;
      runPushRegistration({
        userId,
        isDevice: Device.isDevice,
        projectId: easProjectId(),
        platform: pushPlatform(Platform.OS),
        getPermission: async () => toStatus(await Notifications.getPermissionsAsync()),
        requestPermission: async () => toStatus(await Notifications.requestPermissionsAsync()),
        getToken: async (projectId) => (await Notifications.getExpoPushTokenAsync({ projectId })).data,
        readStored: () => pushTokenStore.read(),
        saveStored: (v) => pushTokenStore.save(v),
        register: (a) => registerPushToken(getSupabase(), a),
      })
        .then(
          (r) => {
            last = r;
          },
          () => {
            // 네트워크 등으로 실패하면 다음에 앱이 앞으로 올 때 다시 한다(토큰 값은 남기지 않는다)
            last = 'failed';
          },
        )
        .finally(() => {
          running = false;
        });
    };
    run();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && (last === 'denied' || last === 'failed')) run();
    });
    return () => sub.remove();
  }, [userId]);
}

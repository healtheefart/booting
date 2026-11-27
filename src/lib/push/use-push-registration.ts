import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { getSupabase } from '@/src/lib/supabase';

import { pushTokenCleanup, pushTokenStore } from './device-token';
import { pushPlatform, runPushRegistration, type PermissionStatus, type PushRegistrationResult } from './register';
import { registerPushToken } from './token-store';

const toStatus = (r: { status: string }): PermissionStatus =>
  r.status === 'granted' ? 'granted' : r.status === 'denied' ? 'denied' : 'undetermined';

/** EAS 프로젝트 id(app.config.ts `extra.eas.projectId`). 아직 없으면 등록을 건너뛴다. */
export function easProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const id = extra?.eas?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/**
 * 로그인(온보딩 끝)한 동안 이 기기 푸시 토큰을 등록한다(AUTH-R7). 앱 시작마다 저장값과 비교한다.
 * 권한을 거부했으면 앱이 앞으로 올 때 다시 확인한다(설정에서 켜고 돌아온 경우). 폴링하지 않는다.
 * `ready`(알림 설정·Android 채널 만들기)가 끝난 뒤에 등록한다. 정리(로그아웃·사용자 바뀜) 뒤에는 진행 중이던
 * 등록이 서버 등록·저장값 저장을 하지 않는다(AUTH-R9).
 */
export function usePushRegistration(userId: string | null, ready: Promise<unknown>): void {
  useEffect(() => {
    if (userId === null) return;
    let alive = true;
    let last: PushRegistrationResult | 'failed' | null = null;
    let running = false;
    const run = () => {
      if (running) return;
      running = true;
      ready
        .then(() => (alive ? register() : 'skipped'))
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
    const register = () =>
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
        // 지울 목록에 같은 토큰이 있으면 빼고 등록한다(뒤늦은 flush가 새 등록을 지우지 않게, #103)
        register: (a) => pushTokenCleanup.beforeRegister(a.token, () => registerPushToken(getSupabase(), a)),
        isActive: () => alive,
      });
    run();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && (last === 'denied' || last === 'failed')) run();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [userId, ready]);
}

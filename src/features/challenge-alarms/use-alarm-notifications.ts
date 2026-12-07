import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useCanRecordNow } from '@/src/features/challenge-tab';
import { useUploadJobs } from '@/src/features/records';

import { createDismissQueue } from './dismiss-queue';
import { dismissWithSupabase } from './hooks';
import { handleChallengeAlarmResponse } from './notification';

// 챌린지 알림 응답 연결(CHL-R22). src/lib/push의 usePushResponse는 이 data를 모르므로 이동하지 않고, 여기서 따로 붙인다.
// 한 번 처리한 응답(알림 id + 누른 버튼)은 다시 처리하지 않는다(콜드 스타트의 마지막 응답과 리스너가 같은 응답을
// 함께 줄 수 있고, 다시 로그인해 다시 붙어도 같은 알림으로 또 이동·무시하지 않게).
const handled = new Set<string>();

/** 테스트용: 처리 기록을 비운다 */
export const resetHandledAlarmResponses = () => handled.clear();

/** [무시] 대기열(기기 보안 저장소에 회차 id만) */
export const alarmDismissQueue = createDismissQueue({ store: SecureStore, dismiss: dismissWithSupabase });

/**
 * 로그인(온보딩 끝)한 동안만 붙인다. 화면 이동은 부르는 쪽(app/)이 한다.
 * [기록하기]·본문 탭: 카드 [기록하기]와 같은 규칙(useCanRecordNow, 대기열 기록 포함)으로 촬영 화면 또는 챌린지 탭.
 * [무시]: 알림을 치우고 대기열에 남긴 뒤 보낸다. 붙을 때(앱 시작·로그인)와 앱이 앞으로 올 때 남은 무시를 보낸다(폴링 없음).
 */
export function useChallengeAlarmNotifications(userId: string | null, opts: { navigate(href: string): void }): void {
  const jobs = useUploadJobs(userId);
  const canRecord = useCanRecordNow(userId, jobs);
  const ref = useRef({ navigate: opts.navigate, canRecord });
  useEffect(() => {
    ref.current = { navigate: opts.navigate, canRecord };
  });

  useEffect(() => {
    const run = () => void alarmDismissQueue.flush();
    run();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let alive = true;
    const handle = async (r: Notifications.NotificationResponse | null) => {
      // 떼어 낸 뒤 도착한 응답(콜드 스타트)은 처리하지 않고 다음에 붙을 때 다시 받는다
      if (!r || !alive) return;
      const key = `${r.notification.request.identifier}:${r.actionIdentifier}`;
      if (handled.has(key)) return;
      handled.add(key);
      await handleChallengeAlarmResponse(
        { actionIdentifier: r.actionIdentifier, data: r.notification.request.content.data },
        {
          canRecord: (id) => ref.current.canRecord(id),
          navigate: (href) => {
            if (alive) ref.current.navigate(href);
          },
          dismiss: async (runId) => {
            // 앱을 열지 않는 버튼이라 알림이 남는 기기(Android)도 있어 직접 치운다
            void Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => undefined);
            await alarmDismissQueue.dismiss(runId);
          },
        },
      );
    };
    void Notifications.getLastNotificationResponseAsync().then(handle, () => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => void handle(r));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
}

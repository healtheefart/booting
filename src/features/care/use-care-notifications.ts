import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { getSupabase } from '@/src/lib/supabase';
import { handleCareResponse } from './notification';
import { acknowledgeReminder } from './queries';
import { invalidateAfterPushAcknowledge } from './mutations';

// 챙겨주기 알림 응답 연결(CARE-R4, R5, R9). src/lib/push의 usePushResponse는 챙겨주기 data를 버리므로
// 여기서 따로 붙인다. 한 번 처리한 응답(알림 id + 누른 버튼)은 다시 처리하지 않는다(콜드 스타트와 리스너가
// 같은 응답을 함께 줄 수 있고, 다시 로그인해 다시 붙어도 같은 알림으로 또 확인·이동하지 않게).
const handled = new Set<string>();

/** 테스트용: 처리 기록을 비운다 */
export const resetHandledCareResponses = () => handled.clear();

/** 로그인한 동안만 붙인다. 화면 이동은 부르는 쪽(app/)이 한다. */
export function useCareNotifications(opts: { navigate(href: string): void }): void {
  const qc = useQueryClient();
  const ref = useRef(opts);
  useEffect(() => {
    ref.current = opts;
  });
  useEffect(() => {
    let alive = true;
    const handle = async (r: Notifications.NotificationResponse | null) => {
      // 떼어 낸 뒤 도착한 응답(콜드 스타트)은 처리하지 않고 다음에 붙을 때 다시 받는다
      if (!r || !alive) return;
      const key = `${r.notification.request.identifier}:${r.actionIdentifier}`;
      if (handled.has(key)) return;
      handled.add(key);
      await handleCareResponse(
        { actionIdentifier: r.actionIdentifier, data: r.notification.request.content.data },
        {
          acknowledge: async (id) => {
            await acknowledgeReminder(getSupabase(), id);
            // 이미 열린 확인 모달·목록·상세가 새 상태를 읽게 한다. 다시 읽기는 기다리지 않는다.
            void invalidateAfterPushAcknowledge(qc).catch(() => undefined);
          },
          navigate: (href) => {
            if (alive) ref.current.navigate(href);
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
  }, [qc]);
}

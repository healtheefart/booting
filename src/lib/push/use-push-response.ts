import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';

import { planPushResponse, type PushResponsePlan } from './notifications';
import { parsePushData, type PushData } from './payload';

// 한 번 처리한 응답(알림 id + 누른 버튼)은 다시 처리하지 않는다. 콜드 스타트의 마지막 응답과 리스너가
// 같은 응답을 함께 줄 수 있고, 다시 로그인해 이 훅이 다시 붙어도 같은 알림으로 또 이동하지 않게 한다.
const handled = new Set<string>();

/** 테스트용: 처리 기록을 비운다 */
export const resetHandledPushResponses = () => handled.clear();

export type PushResponseOptions = {
  /** 찌르기 [기록하기]: 지금 그 챌린지를 기록할 수 있는가 */
  canRecord(challengeId: string): Promise<boolean>;
  navigate(plan: PushResponsePlan): void;
  /** 앱이 켜져 있을 때 받은 부팅 푸시(배지 다시 읽기 등) */
  onForeground?(d: PushData): void;
};

/**
 * 알림 응답 처리(CHAT-R8, R14, SOC-R3). 앱이 꺼져 있다가 알림으로 열린 경우(콜드 스타트)도 처리한다.
 * 부팅 data가 아닌 알림(챙겨주기 등)은 건드리지 않는다. 로그인한 동안만 붙인다.
 */
export function usePushResponse(opts: PushResponseOptions): void {
  const ref = useRef(opts);
  // 최신 콜백을 쓴다(리스너는 한 번만 붙인다)
  useEffect(() => {
    ref.current = opts;
  });
  useEffect(() => {
    let alive = true;
    const handle = async (r: Notifications.NotificationResponse | null) => {
      if (!r) return;
      const key = `${r.notification.request.identifier}:${r.actionIdentifier}`;
      if (handled.has(key)) return;
      handled.add(key);
      const plan = await planPushResponse(r.actionIdentifier, r.notification.request.content.data, (id) =>
        ref.current.canRecord(id),
      );
      if (plan && alive) ref.current.navigate(plan);
    };
    void Notifications.getLastNotificationResponseAsync().then(handle, () => undefined);
    const responses = Notifications.addNotificationResponseReceivedListener((r) => void handle(r));
    const received = Notifications.addNotificationReceivedListener((n) => {
      const d = parsePushData(n.request.content.data);
      if (d) ref.current.onForeground?.(d);
    });
    return () => {
      alive = false;
      responses.remove();
      received.remove();
    };
  }, []);
}

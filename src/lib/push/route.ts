import type { PushData } from './payload';

// 푸시를 눌렀을 때 갈 화면(CHAT-R8, R14, SOC-R3, REC-R17, ADR-0024).

/**
 * 알림 본문을 그냥 눌렀을 때 expo-notifications가 주는 액션 식별자
 * (`Notifications.DEFAULT_ACTION_IDENTIFIER`와 같은 값). src/lib는 features를 import할 수 없어서
 * src/features/care/notification.ts의 같은 상수를 따로 둔다.
 */
export const PUSH_DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';

export const NUDGE_RECORD_ACTION = 'record';
export const NUDGE_CHECK_ACTION = 'check';

/**
 * 찌르기 알림 버튼 카테고리. expo-notifications를 import하지 않는 상수이고, 등록은 화면 쪽(Task 14)에서 한다.
 * id는 send-push(`supabase/functions/_shared/expo.ts`의 `NUDGE_CATEGORY_ID`)가 붙이는 값과 같아야 한다.
 */
export const NUDGE_CATEGORY = {
  id: 'nudge',
  actions: [
    { identifier: NUDGE_RECORD_ACTION, buttonTitle: '기록하기', options: { opensAppToForeground: true } },
    { identifier: NUDGE_CHECK_ACTION, buttonTitle: '확인하기', options: { opensAppToForeground: true } },
  ],
} as const;

/** 알림 본문을 눌렀을 때의 경로 */
export function routeForPush(d: PushData): string {
  switch (d.kind) {
    case 'chat':
      return `/group/${d.groupId}?tab=chat`;
    case 'activity':
      // 화면 쪽에서 챌린지 탭을 아래에 깔고 연다(ADR-0024)
      return `/challenge/${d.challengeId}/reel/${d.userId}/${d.dayKey}`;
    case 'nudge':
      // 갑자기 카메라가 켜지지 않도록 챌린지 탭으로 보낸다
      return '/';
    case 'media_expiring':
      // 그 날짜를 여는 것은 M4
      return `/my-records?day=${d.dayKey}`;
  }
}

/**
 * 알림 응답(버튼·본문 탭)의 경로. 찌르기 [기록하기]는 지금 기록할 수 있으면 촬영 모달, 아니면 챌린지 탭.
 * [확인하기]와 본문 탭은 챌린지 탭. 찌르기가 아니면 `routeForPush`와 같다.
 */
export function nudgeResponseRoute(actionIdentifier: string, d: PushData, canRecord: boolean): string {
  if (d.kind === 'nudge' && actionIdentifier === NUDGE_RECORD_ACTION) {
    return canRecord ? `/record/${d.challengeId}` : '/';
  }
  return routeForPush(d);
}

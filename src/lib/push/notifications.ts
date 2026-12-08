import { parsePushData, type PushData } from './payload';
import { shouldPresent } from './presentation';
import { routeForPush } from './route';

// expo-notifications 연결의 판단 부분(CHAT-R8, R14). 모듈은 주입받아 테스트한다.

export const ANDROID_CHANNEL_ID = 'default';
/** OS 설정 화면에 보이는 알림 채널 이름 */
export const ANDROID_CHANNEL_NAME = '부팅 알림';

export type NotificationBehavior = {
  shouldShowBanner: boolean;
  shouldShowList: boolean;
  shouldPlaySound: boolean;
  shouldSetBadge: boolean;
};

/** 앱이 켜져 있을 때 받은 알림을 띄울지. 같은 그룹 채팅을 보고 있으면 채팅·활동 소식은 띄우지 않는다. */
export function notificationBehavior(rawData: unknown, viewingChatGroupId: string | null): NotificationBehavior {
  const show = shouldPresent(parsePushData(rawData), viewingChatGroupId);
  return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
}

type NotificationLike = { request: { identifier: string; content: { data?: unknown } } };

export type NotificationAction = {
  identifier: string;
  buttonTitle: string;
  options: { opensAppToForeground: boolean };
};

/** 알림 버튼 카테고리. 기능 쪽(예: 챌린지 알림)이 정의하고 app/이 넘긴다(src/lib는 features를 모른다) */
export type NotificationCategory = { id: string; actions: readonly NotificationAction[] };

export type NotificationsLike = {
  setNotificationHandler(h: { handleNotification(n: NotificationLike): Promise<NotificationBehavior> }): void;
  setNotificationCategoryAsync(id: string, actions: NotificationAction[]): Promise<unknown>;
  setNotificationChannelAsync(id: string, channel: { name: string; importance: number }): Promise<unknown>;
};

/**
 * 앱 시작 때 한 번: 포그라운드 표시 규칙, 알림 버튼 카테고리, Android 기본 채널.
 * Android 13+는 채널이 있어야 권한 요청이 뜨므로 토큰 받기 전에 부른다.
 * 카테고리 하나의 등록이 실패해도(지원하지 않는 환경 등) 나머지와 채널은 등록한다.
 */
export async function configureNotifications(
  n: NotificationsLike,
  opts: {
    os: string;
    maxImportance: number;
    viewingChatGroupId: () => string | null;
    categories?: readonly NotificationCategory[];
  },
): Promise<void> {
  n.setNotificationHandler({
    handleNotification: async (notification) =>
      notificationBehavior(notification.request.content.data, opts.viewingChatGroupId()),
  });
  for (const c of opts.categories ?? []) {
    await n
      .setNotificationCategoryAsync(
        c.id,
        c.actions.map((a) => ({ identifier: a.identifier, buttonTitle: a.buttonTitle, options: { ...a.options } })),
      )
      .catch(() => undefined);
  }
  if (opts.os === 'android') {
    await n.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: ANDROID_CHANNEL_NAME,
      importance: opts.maxImportance,
    });
  }
}

export type PushResponsePlan = {
  path: string;
  /** 챌린지 탭(`/`)을 먼저 열고 그 위에 연다(활동 소식, ADR-0024) */
  overTabs: boolean;
};

/**
 * 알림 응답(본문 탭·버튼)으로 갈 곳. 부팅 data가 아니면 null.
 * 챌린지 알림(kind 'challenge_alarm')도 null이다. 버튼·기록 가능 판단은 기능 쪽(src/features/challenge-alarms)이 한다.
 */
export function planPushResponse(rawData: unknown): PushResponsePlan | null {
  const d: PushData | null = parsePushData(rawData);
  if (!d) return null;
  return { path: routeForPush(d), overTabs: d.kind === 'activity' };
}

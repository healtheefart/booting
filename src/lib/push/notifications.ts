import { parsePushData, type PushData } from './payload';
import { shouldPresent } from './presentation';
import { NUDGE_CATEGORY, NUDGE_RECORD_ACTION, nudgeResponseRoute } from './route';

// expo-notifications 연결의 판단 부분(CHAT-R8, R14, SOC-R3). 모듈은 주입받아 테스트한다.
// 챙겨주기(care) data는 parsePushData가 null을 돌려주므로 여기서는 표시만 하고 이동하지 않는다(M3가 연결).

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

export type NotificationsLike = {
  setNotificationHandler(h: { handleNotification(n: NotificationLike): Promise<NotificationBehavior> }): void;
  setNotificationCategoryAsync(
    id: string,
    actions: { identifier: string; buttonTitle: string; options: { opensAppToForeground: boolean } }[],
  ): Promise<unknown>;
  setNotificationChannelAsync(id: string, channel: { name: string; importance: number }): Promise<unknown>;
};

/**
 * 앱 시작 때 한 번: 포그라운드 표시 규칙, 찌르기 알림 버튼 카테고리, Android 기본 채널.
 * Android 13+는 채널이 있어야 권한 요청이 뜨므로 토큰 받기 전에 부른다.
 */
export async function configureNotifications(
  n: NotificationsLike,
  opts: { os: string; maxImportance: number; viewingChatGroupId: () => string | null },
): Promise<void> {
  n.setNotificationHandler({
    handleNotification: async (notification) =>
      notificationBehavior(notification.request.content.data, opts.viewingChatGroupId()),
  });
  await n.setNotificationCategoryAsync(
    NUDGE_CATEGORY.id,
    NUDGE_CATEGORY.actions.map((a) => ({
      identifier: a.identifier,
      buttonTitle: a.buttonTitle,
      options: { ...a.options },
    })),
  );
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
 * 알림 응답(본문 탭·버튼)으로 갈 곳. 부팅 data가 아니면(챙겨주기 등) null.
 * 찌르기 [기록하기]일 때만 지금 기록할 수 있는지 묻는다. 묻다가 실패하면 기록할 수 없는 것으로 본다(챌린지 탭).
 */
export async function planPushResponse(
  actionIdentifier: string,
  rawData: unknown,
  canRecord: (challengeId: string) => Promise<boolean>,
): Promise<PushResponsePlan | null> {
  const d: PushData | null = parsePushData(rawData);
  if (!d) return null;
  let can = false;
  if (d.kind === 'nudge' && actionIdentifier === NUDGE_RECORD_ACTION) {
    can = await canRecord(d.challengeId).catch(() => false);
  }
  return { path: nudgeResponseRoute(actionIdentifier, d, can), overTabs: d.kind === 'activity' };
}

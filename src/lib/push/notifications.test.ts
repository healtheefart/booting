import {
  ANDROID_CHANNEL_ID,
  configureNotifications,
  notificationBehavior,
  planPushResponse,
  type NotificationsLike,
} from './notifications';
import { NUDGE_CHECK_ACTION, NUDGE_RECORD_ACTION, PUSH_DEFAULT_ACTION } from './route';

const G = '11111111-1111-4111-8111-111111111111';
const H = '55555555-5555-4555-8555-555555555555';
const C = '22222222-2222-4222-8222-222222222222';
const U = '33333333-3333-4333-8333-333333333333';
const M = '44444444-4444-4444-8444-444444444444';
const chat = { kind: 'chat', groupId: G };
const activity = { kind: 'activity', groupId: G, messageId: M, challengeId: C, userId: U, dayKey: '2026-11-26' };
const nudge = { kind: 'nudge', challengeId: C, groupId: G };
const care = { kind: 'care_reminder', reminderId: M };

function fakeNotifications() {
  const n = {
    handler: null as Parameters<NotificationsLike['setNotificationHandler']>[0] | null,
    setNotificationHandler: jest.fn((h: Parameters<NotificationsLike['setNotificationHandler']>[0]) => {
      n.handler = h;
    }),
    setNotificationCategoryAsync: jest.fn(async () => ({})),
    setNotificationChannelAsync: jest.fn(async () => ({})),
  };
  return n;
}

describe('notificationBehavior', () => {
  it('CHAT-R8: 같은 그룹 채팅을 보는 중이면 chat·activity는 띄우지 않고, 그 밖은 띄운다', () => {
    const hidden = { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
    const shown = { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
    expect(notificationBehavior(chat, G)).toEqual(hidden);
    expect(notificationBehavior(activity, G)).toEqual(hidden);
    expect(notificationBehavior(chat, H)).toEqual(shown);
    expect(notificationBehavior(nudge, G)).toEqual(shown);
    // 챙겨주기처럼 부팅 채팅 data가 아니면 그대로 띄운다
    expect(notificationBehavior(care, G)).toEqual(shown);
  });
});

describe('configureNotifications', () => {
  it('SOC-R3: 표시 규칙·찌르기 카테고리(기록하기·확인하기)·Android 기본 채널을 등록한다', async () => {
    const n = fakeNotifications();
    let viewing: string | null = G;
    await configureNotifications(n, { os: 'android', maxImportance: 5, viewingChatGroupId: () => viewing });
    expect(n.setNotificationCategoryAsync).toHaveBeenCalledWith('nudge', [
      { identifier: NUDGE_RECORD_ACTION, buttonTitle: '기록하기', options: { opensAppToForeground: true } },
      { identifier: NUDGE_CHECK_ACTION, buttonTitle: '확인하기', options: { opensAppToForeground: true } },
    ]);
    expect(n.setNotificationChannelAsync).toHaveBeenCalledWith(ANDROID_CHANNEL_ID, {
      name: '부팅 알림',
      importance: 5,
    });
    expect(ANDROID_CHANNEL_ID).toBe('default');
    const note = (data: unknown) => ({ request: { identifier: 'n1', content: { data } } });
    await expect(n.handler?.handleNotification(note(chat))).resolves.toEqual(
      expect.objectContaining({ shouldShowBanner: false }),
    );
    viewing = null;
    await expect(n.handler?.handleNotification(note(chat))).resolves.toEqual(
      expect.objectContaining({ shouldShowBanner: true }),
    );
  });

  it('CHAT-R8: iOS에는 Android 채널을 만들지 않는다', async () => {
    const n = fakeNotifications();
    await configureNotifications(n, { os: 'ios', maxImportance: 5, viewingChatGroupId: () => null });
    expect(n.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe('planPushResponse', () => {
  it('CHAT-R8: 채팅 푸시는 그 그룹 채팅, 챌린지 탭 위가 아님', async () => {
    await expect(planPushResponse(PUSH_DEFAULT_ACTION, chat, async () => true)).resolves.toEqual({
      path: `/group/${G}?tab=chat`,
      overTabs: false,
    });
  });

  it('CHAT-R14: 활동 소식은 챌린지 탭을 아래에 깔고 하루 영상', async () => {
    await expect(planPushResponse(PUSH_DEFAULT_ACTION, activity, async () => true)).resolves.toEqual({
      path: `/challenge/${C}/reel/${U}/2026-11-26`,
      overTabs: true,
    });
  });

  it('SOC-R3: 찌르기 [기록하기]는 기록할 수 있을 때만 촬영, 확인 실패·불가면 챌린지 탭', async () => {
    const can = jest.fn(async () => true);
    await expect(planPushResponse(NUDGE_RECORD_ACTION, nudge, can)).resolves.toEqual({
      path: `/record/${C}`,
      overTabs: false,
    });
    expect(can).toHaveBeenCalledWith(C);
    await expect(planPushResponse(NUDGE_RECORD_ACTION, nudge, async () => false)).resolves.toEqual({
      path: '/',
      overTabs: false,
    });
    await expect(
      planPushResponse(NUDGE_RECORD_ACTION, nudge, () => Promise.reject(new Error('offline'))),
    ).resolves.toEqual({ path: '/', overTabs: false });
  });

  it('SOC-R3: 찌르기 [확인하기]·본문 탭은 기록 가능 여부를 묻지 않고 챌린지 탭', async () => {
    const can = jest.fn(async () => true);
    await expect(planPushResponse(NUDGE_CHECK_ACTION, nudge, can)).resolves.toEqual({ path: '/', overTabs: false });
    await expect(planPushResponse(PUSH_DEFAULT_ACTION, nudge, can)).resolves.toEqual({ path: '/', overTabs: false });
    expect(can).not.toHaveBeenCalled();
  });

  it('CHAT-R8: 부팅 data가 아니면(챙겨주기 등) 아무것도 하지 않는다', async () => {
    await expect(planPushResponse(PUSH_DEFAULT_ACTION, care, async () => true)).resolves.toBeNull();
    await expect(planPushResponse(PUSH_DEFAULT_ACTION, undefined, async () => true)).resolves.toBeNull();
  });
});

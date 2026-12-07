import {
  ANDROID_CHANNEL_ID,
  configureNotifications,
  notificationBehavior,
  planPushResponse,
  type NotificationsLike,
} from './notifications';

const G = '11111111-1111-4111-8111-111111111111';
const H = '55555555-5555-4555-8555-555555555555';
const C = '22222222-2222-4222-8222-222222222222';
const U = '33333333-3333-4333-8333-333333333333';
const M = '44444444-4444-4444-8444-444444444444';
const chat = { kind: 'chat', groupId: G };
const activity = { kind: 'activity', groupId: G, messageId: M, challengeId: C, userId: U, dayKey: '2026-11-26' };
const unknown = { kind: 'unknown' };

function fakeNotifications() {
  const n = {
    handler: null as Parameters<NotificationsLike['setNotificationHandler']>[0] | null,
    setNotificationHandler: jest.fn((h: Parameters<NotificationsLike['setNotificationHandler']>[0]) => {
      n.handler = h;
    }),
    setNotificationChannelAsync: jest.fn(async () => ({})),
    setNotificationCategoryAsync: jest.fn(async (_id: string, _actions: unknown) => ({})),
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
    // 부팅 채팅 data가 아니면 그대로 띄운다
    expect(notificationBehavior(unknown, G)).toEqual(shown);
  });
});

describe('configureNotifications', () => {
  it('CHAT-R8: 표시 규칙·Android 기본 채널을 등록한다', async () => {
    const n = fakeNotifications();
    let viewing: string | null = G;
    await configureNotifications(n, { os: 'android', maxImportance: 5, viewingChatGroupId: () => viewing });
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

  it('CHL-R22: 받은 알림 버튼 카테고리를 등록한다. 하나가 실패해도 나머지와 채널은 등록한다', async () => {
    const n = fakeNotifications();
    n.setNotificationCategoryAsync.mockImplementationOnce(async () => {
      throw new Error('unsupported');
    });
    const actions = [{ identifier: 'record', buttonTitle: '기록하기', options: { opensAppToForeground: true } }];
    await configureNotifications(n, {
      os: 'android',
      maxImportance: 5,
      viewingChatGroupId: () => null,
      categories: [
        { id: 'a', actions },
        { id: 'challenge_alarm', actions },
      ],
    });
    expect(n.setNotificationCategoryAsync).toHaveBeenCalledTimes(2);
    expect(n.setNotificationCategoryAsync).toHaveBeenLastCalledWith('challenge_alarm', actions);
    expect(n.setNotificationChannelAsync).toHaveBeenCalled();
  });

  it('CHAT-R8: iOS에는 Android 채널을 만들지 않는다', async () => {
    const n = fakeNotifications();
    await configureNotifications(n, { os: 'ios', maxImportance: 5, viewingChatGroupId: () => null });
    expect(n.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe('planPushResponse', () => {
  it('CHAT-R8: 채팅 푸시는 그 그룹 채팅, 챌린지 탭 위가 아님', () => {
    expect(planPushResponse(chat)).toEqual({ path: `/group/${G}?tab=chat`, overTabs: false });
  });

  it('CHAT-R14: 활동 소식은 챌린지 탭을 아래에 깔고 하루 영상', () => {
    expect(planPushResponse(activity)).toEqual({
      path: `/challenge/${C}/reel/${U}/2026-11-26`,
      overTabs: true,
    });
  });

  it('CHAT-R8: 부팅 data가 아니면 아무것도 하지 않는다', () => {
    expect(planPushResponse({ kind: 'unknown' })).toBeNull();
    expect(planPushResponse(undefined)).toBeNull();
  });

  it('CHL-R22: 챌린지 알림 data는 일반 처리에서 이동하지 않는다(기능 쪽이 따로 처리해 두 번 이동하지 않게)', () => {
    expect(planPushResponse({ kind: 'challenge_alarm', runId: M, challengeId: C, groupId: G })).toBeNull();
  });
});

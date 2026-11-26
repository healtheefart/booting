import type { PushData } from './payload';
import {
  NUDGE_CATEGORY,
  NUDGE_CHECK_ACTION,
  NUDGE_RECORD_ACTION,
  PUSH_DEFAULT_ACTION,
  nudgeResponseRoute,
  routeForPush,
} from './route';

const G = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const U = '33333333-3333-4333-8333-333333333333';
const M = '44444444-4444-4444-8444-444444444444';

const chat: PushData = { kind: 'chat', groupId: G };
const activity: PushData = {
  kind: 'activity',
  groupId: G,
  messageId: M,
  challengeId: C,
  userId: U,
  dayKey: '2026-11-26',
};
const nudge: PushData = { kind: 'nudge', challengeId: C, groupId: G };
const expiring: PushData = { kind: 'media_expiring', dayKey: '2025-12-01' };

describe('routeForPush', () => {
  it('CHAT-R8: chat 푸시는 그 그룹 채팅 경로', () => {
    expect(routeForPush(chat)).toBe(`/group/${G}?tab=chat`);
  });

  it('REC-R17: media_expiring은 내 기록 탭과 day', () => {
    expect(routeForPush(expiring)).toBe('/my-records?day=2025-12-01');
  });

  it('CHAT-R14: activity 푸시는 그 사람의 그날 하루 영상 경로', () => {
    expect(routeForPush(activity)).toBe(`/challenge/${C}/reel/${U}/2026-11-26`);
  });
});

describe('nudgeResponseRoute', () => {
  it('SOC-R3: 찌르기 기록하기는 기록할 수 있으면 촬영 모달, 없으면 챌린지 탭', () => {
    expect(nudgeResponseRoute(NUDGE_RECORD_ACTION, nudge, true)).toBe(`/record/${C}`);
    expect(nudgeResponseRoute(NUDGE_RECORD_ACTION, nudge, false)).toBe('/');
  });

  it('SOC-R3: 찌르기 확인하기와 본문 탭은 챌린지 탭', () => {
    expect(nudgeResponseRoute(NUDGE_CHECK_ACTION, nudge, true)).toBe('/');
    expect(nudgeResponseRoute(PUSH_DEFAULT_ACTION, nudge, true)).toBe('/');
    expect(routeForPush(nudge)).toBe('/');
    // 찌르기가 아니면 routeForPush와 같다
    expect(nudgeResponseRoute(PUSH_DEFAULT_ACTION, chat, true)).toBe(routeForPush(chat));
    expect(nudgeResponseRoute(NUDGE_RECORD_ACTION, activity, true)).toBe(routeForPush(activity));
  });

  it('SOC-R3: 찌르기 알림 카테고리는 기록하기·확인하기 버튼', () => {
    // send-push(_shared/expo.ts NUDGE_CATEGORY_ID)와 같은 id
    expect(NUDGE_CATEGORY.id).toBe('nudge');
    expect(NUDGE_CATEGORY.actions.map((a) => [a.identifier, a.buttonTitle])).toEqual([
      [NUDGE_RECORD_ACTION, '기록하기'],
      [NUDGE_CHECK_ACTION, '확인하기'],
    ]);
    expect(NUDGE_RECORD_ACTION).toBe('record');
    expect(NUDGE_CHECK_ACTION).toBe('check');
    // expo-notifications의 DEFAULT_ACTION_IDENTIFIER와 같은 값
    expect(PUSH_DEFAULT_ACTION).toBe('expo.modules.notifications.actions.DEFAULT');
  });
});

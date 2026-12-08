import type { PushData } from './payload';
import { PUSH_DEFAULT_ACTION, routeForPush } from './route';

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

describe('routeForPush 쪽지', () => {
  it('NOTE-R4: note 푸시는 그 쪽지의 답장 화면', () => {
    expect(routeForPush({ kind: 'note', noteId: M, roomId: G })).toBe(`/(modals)/note-reply/${M}?roomId=${G}`);
  });

  it('NOTE-R8: note_reply 푸시는 그 방 채팅', () => {
    expect(routeForPush({ kind: 'note_reply', noteId: M, roomId: G })).toBe(`/group/${G}?tab=chat`);
  });
});

describe('PUSH_DEFAULT_ACTION', () => {
  it('CHAT-R8: expo-notifications의 DEFAULT_ACTION_IDENTIFIER와 같은 값', () => {
    expect(PUSH_DEFAULT_ACTION).toBe('expo.modules.notifications.actions.DEFAULT');
  });
});

import { parsePushData } from './payload';

const G = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const U = '33333333-3333-4333-8333-333333333333';
const M = '44444444-4444-4444-8444-444444444444';

describe('parsePushData', () => {
  it('CHAT-R8: 알 수 없는 kind·uuid 아님은 parsePushData null', () => {
    expect(parsePushData({ kind: 'chat', groupId: G })).toEqual({ kind: 'chat', groupId: G });
    expect(
      parsePushData({ kind: 'activity', groupId: G, messageId: M, challengeId: C, userId: U, dayKey: '2026-11-26' }),
    ).toEqual({ kind: 'activity', groupId: G, messageId: M, challengeId: C, userId: U, dayKey: '2026-11-26' });
    expect(parsePushData({ kind: 'media_expiring', dayKey: '2025-12-01' })).toEqual({
      kind: 'media_expiring',
      dayKey: '2025-12-01',
    });

    expect(parsePushData({ kind: 'party', groupId: G })).toBeNull();
    expect(parsePushData({ kind: 'chat', groupId: 'not-a-uuid' })).toBeNull();
    // 활동 소식에 이동 정보가 빠지면 버린다(2026-11-26 #6)
    expect(parsePushData({ kind: 'activity', groupId: G, messageId: M })).toBeNull();
    expect(
      parsePushData({ kind: 'activity', groupId: G, messageId: M, challengeId: C, userId: U, dayKey: '26-11-2026' }),
    ).toBeNull();
    expect(parsePushData({ kind: 'media_expiring', dayKey: '2025/12/01' })).toBeNull();
    // 없앤 종류(찌르기·챙겨주기)의 data는 읽지 않는다(ADR-0033)
    expect(parsePushData({ kind: 'nudge', challengeId: C, groupId: G })).toBeNull();
    expect(parsePushData({ kind: 'care_reminder', reminderId: M })).toBeNull();
    expect(parsePushData(null)).toBeNull();
    expect(parsePushData('chat')).toBeNull();
  });

  it('NOTE-R4·NOTE-R8: note·note_reply data는 쪽지 id와 방 id를 읽는다', () => {
    expect(parsePushData({ kind: 'note', noteId: M, roomId: G })).toEqual({ kind: 'note', noteId: M, roomId: G });
    expect(parsePushData({ kind: 'note_reply', noteId: M, roomId: G })).toEqual({
      kind: 'note_reply',
      noteId: M,
      roomId: G,
    });
    expect(parsePushData({ kind: 'note', noteId: 'x', roomId: G })).toBeNull();
    expect(parsePushData({ kind: 'note_reply', noteId: M })).toBeNull();
  });
});

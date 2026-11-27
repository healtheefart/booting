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
    expect(parsePushData({ kind: 'nudge', challengeId: C, groupId: G })).toEqual({
      kind: 'nudge',
      challengeId: C,
      groupId: G,
    });
    expect(parsePushData({ kind: 'media_expiring', dayKey: '2025-12-01' })).toEqual({
      kind: 'media_expiring',
      dayKey: '2025-12-01',
    });

    expect(parsePushData({ kind: 'party', groupId: G })).toBeNull();
    expect(parsePushData({ kind: 'chat', groupId: 'not-a-uuid' })).toBeNull();
    expect(parsePushData({ kind: 'nudge', challengeId: '1', groupId: G })).toBeNull();
    // 활동 소식에 이동 정보가 빠지면 버린다(2026-11-26 #6)
    expect(parsePushData({ kind: 'activity', groupId: G, messageId: M })).toBeNull();
    expect(
      parsePushData({ kind: 'activity', groupId: G, messageId: M, challengeId: C, userId: U, dayKey: '26-11-2026' }),
    ).toBeNull();
    expect(parsePushData({ kind: 'media_expiring', dayKey: '2025/12/01' })).toBeNull();
    // 챙겨주기 data는 챙겨주기 기능이 따로 읽는다
    expect(parsePushData({ kind: 'care_reminder', reminderId: M })).toBeNull();
    expect(parsePushData(null)).toBeNull();
    expect(parsePushData('chat')).toBeNull();
  });
});

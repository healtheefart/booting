import { shouldPresent } from './presentation';

const G = '11111111-1111-4111-8111-111111111111';
const H = '55555555-5555-4555-8555-555555555555';
const C = '22222222-2222-4222-8222-222222222222';
const U = '33333333-3333-4333-8333-333333333333';
const M = '44444444-4444-4444-8444-444444444444';

describe('shouldPresent', () => {
  it('CHAT-R8: 같은 그룹 채팅을 보는 중이면 chat·activity 표시 안 함, 다른 그룹·기록 만료는 표시', () => {
    const chat = { kind: 'chat', groupId: G } as const;
    const activity = {
      kind: 'activity',
      groupId: G,
      messageId: M,
      challengeId: C,
      userId: U,
      dayKey: '2026-11-26',
    } as const;

    expect(shouldPresent(chat, G)).toBe(false);
    expect(shouldPresent(activity, G)).toBe(false);

    expect(shouldPresent(chat, H)).toBe(true);
    expect(shouldPresent(activity, H)).toBe(true);
    expect(shouldPresent(chat, null)).toBe(true);
    expect(shouldPresent({ kind: 'media_expiring', dayKey: '2025-12-01' }, G)).toBe(true);
    // 해석하지 못한 data(예: 이 앱이 모르는 종류)는 그대로 보여 준다
    expect(shouldPresent(null, G)).toBe(true);
  });

  it('NOTE-R4·NOTE-R8: 쪽지·답장 푸시는 그 방을 보고 있어도 띄운다(기존 규칙: chat·activity만 숨김)', () => {
    expect(shouldPresent({ kind: 'note', noteId: M, roomId: G }, G)).toBe(true);
    expect(shouldPresent({ kind: 'note_reply', noteId: M, roomId: G }, G)).toBe(true);
  });
});

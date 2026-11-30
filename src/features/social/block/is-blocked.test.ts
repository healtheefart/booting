import { isBlockedSender, markBlockedSender } from './is-blocked';

describe('isBlockedSender', () => {
  it('SOC-R12: isBlockedSender', () => {
    const blocked = new Set(['u2']);
    expect(isBlockedSender('u2', blocked)).toBe(true);
    expect(isBlockedSender('u3', blocked)).toBe(false);
    // 시스템 메시지(보낸 사람 없음)는 보낸 사람으로 접지 않는다
    expect(isBlockedSender(null, blocked)).toBe(false);
    expect(isBlockedSender('u2', new Set())).toBe(false);
  });
});

describe('markBlockedSender', () => {
  const rows = [
    { id: 'm1', sender_id: 'u2', is_blocked_sender: false },
    { id: 'm2', sender_id: 'u3', is_blocked_sender: false },
    { id: 'm3', sender_id: null, is_blocked_sender: true },
  ];

  it('SOC-R12: 차단하면 그 사람의 메시지만 접고, 해제하면 다시 편다', () => {
    const blocked = markBlockedSender(rows, 'u2', true);
    expect(blocked.map((r) => r.is_blocked_sender)).toEqual([true, false, true]);
    const unblocked = markBlockedSender(blocked, 'u2', false);
    expect(unblocked.map((r) => r.is_blocked_sender)).toEqual([false, false, true]);
  });

  it('SOC-R12: 바뀐 것이 없으면 같은 배열을 돌려준다', () => {
    expect(markBlockedSender(rows, 'u9', true)).toBe(rows);
  });
});

import { chatStrings } from './strings';
import { formatMessageTime } from './message-time';

describe('formatMessageTime', () => {
  it('CHAT-R9: 보낸 시각은 KST 오전·오후 시:분', () => {
    expect(formatMessageTime('2026-11-26T00:12:00Z')).toBe('오전 9:12');
    expect(formatMessageTime('2026-11-26T03:00:00.123456+00:00')).toBe('오후 12:00');
    expect(formatMessageTime('2026-11-25T15:05:00Z')).toBe('오전 12:05');
    expect(formatMessageTime('2026-11-26T14:59:00Z')).toBe('오후 11:59');
  });

  it('CHAT-R9: 접근성 레이블은 닉네임, 시각, 본문', () => {
    expect(chatStrings.messageLabel('엄마', formatMessageTime('2026-11-26T00:12:00Z'), '밥 먹었니')).toBe(
      '엄마, 오전 9:12, 밥 먹었니',
    );
  });
});

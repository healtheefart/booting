import { messageBodySchema } from './body-schema';
import { CHAT_LIMITS, chatStrings } from './strings';

describe('messageBodySchema', () => {
  it('CHAT-R1: 공백만 거부, 1000자 허용, 1001자 거부', () => {
    expect(messageBodySchema.safeParse('').success).toBe(false);
    expect(messageBodySchema.safeParse('   \n\t ').success).toBe(false);
    expect(messageBodySchema.safeParse('가').success).toBe(true);
    expect(messageBodySchema.parse('  밥 먹었어?  ')).toBe('밥 먹었어?');

    const max = '가'.repeat(CHAT_LIMITS.bodyMax);
    expect(messageBodySchema.safeParse(max).success).toBe(true);
    // 앞뒤 공백은 떼고 센다
    expect(messageBodySchema.safeParse(` ${max} `).success).toBe(true);

    const over = messageBodySchema.safeParse('가'.repeat(CHAT_LIMITS.bodyMax + 1));
    expect(over.success).toBe(false);
    expect(over.error?.issues[0]?.message).toBe(chatStrings.bodyTooLong);
    // 이모지는 코드포인트 하나로 센다(DB char_length와 같게)
    expect(messageBodySchema.safeParse('😀'.repeat(CHAT_LIMITS.bodyMax)).success).toBe(true);
  });
});

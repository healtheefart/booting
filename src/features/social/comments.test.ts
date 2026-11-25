import { commentSchema, remainingChars } from './comments';

it('SOC-R2: 공백만 거부, 300자 허용, 301자 거부, remainingChars', () => {
  expect(commentSchema.safeParse('   ').success).toBe(false);
  expect(commentSchema.safeParse('a'.repeat(300)).success).toBe(true);
  const over = commentSchema.safeParse('a'.repeat(301));
  expect(over.success).toBe(false);
  if (!over.success) expect(over.error.issues[0]!.message).toBe('댓글은 1~300자로 써 주세요');
  expect(commentSchema.parse('  hi  ')).toBe('hi');
  expect(remainingChars('abc')).toBe(297);
  expect(remainingChars('a'.repeat(301))).toBe(-1);
});

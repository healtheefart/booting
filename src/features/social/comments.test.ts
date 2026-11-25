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

it('SOC-R2: 이모지는 한 글자로 센다(이모지 300개 허용, 301개 거부)', () => {
  expect(commentSchema.safeParse('💪'.repeat(300)).success).toBe(true);
  expect(commentSchema.safeParse('💪'.repeat(301)).success).toBe(false);
});

it('SOC-R2: remainingChars는 이모지를 한 글자로 센다', () => {
  expect(remainingChars('💪')).toBe(299);
});

it('SOC-R2: remainingChars는 앞뒤 공백을 세지 않는다', () => {
  expect(remainingChars('  abc  ')).toBe(297);
});

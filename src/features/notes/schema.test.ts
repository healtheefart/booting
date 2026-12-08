import { isNoteTooLong, NOTE_BODY_MAX, noteBodySchema } from './schema';

describe('noteBodySchema', () => {
  it('NOTE-R3: 앞뒤 공백을 지운 뒤 1~50자만 받는다', () => {
    expect(noteBodySchema.safeParse('  지금 뭐해요?  ')).toEqual({ success: true, data: '지금 뭐해요?' });
    expect(noteBodySchema.safeParse('가'.repeat(NOTE_BODY_MAX)).success).toBe(true);
    expect(noteBodySchema.safeParse('가'.repeat(NOTE_BODY_MAX + 1)).success).toBe(false);
    expect(noteBodySchema.safeParse(' \n　 ').success).toBe(false);
    expect(noteBodySchema.safeParse('').success).toBe(false);
  });

  it('NOTE-R3: 길이는 코드포인트로 센다(DB char_length와 같다)', () => {
    expect(noteBodySchema.safeParse('😀'.repeat(NOTE_BODY_MAX)).success).toBe(true);
    expect(noteBodySchema.safeParse(` ${'a'.repeat(NOTE_BODY_MAX)} `).success).toBe(true);
  });

  it('NOTE-R3: 50자를 넘었을 때만 안내한다(빈 글·앞뒤 공백은 넘은 것이 아니다)', () => {
    expect(isNoteTooLong('')).toBe(false);
    expect(isNoteTooLong(`  ${'가'.repeat(NOTE_BODY_MAX)}  `)).toBe(false);
    expect(isNoteTooLong('가'.repeat(NOTE_BODY_MAX + 1))).toBe(true);
  });
});

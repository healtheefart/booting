import { sendCareSchema } from './schema';
import { CARE_MESSAGE_EXAMPLES } from './strings';

const base = {
  receiverId: '3f1c2b0e-5d34-4c1a-9b7e-0a1b2c3d4e5f',
  message: '약 드세요',
  emoji: null as string | null,
  repeatIntervalMin: 10,
  maxRepeats: 3,
};
const ok = (o: object) => sendCareSchema.safeParse({ ...base, ...o }).success;
const messages = (o: object): string[] => {
  const r = sendCareSchema.safeParse({ ...base, ...o });
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('sendCareSchema', () => {
  it('CARE-R1: 기본 입력은 통과하고 메시지 앞뒤 공백은 없앤다', () => {
    const r = sendCareSchema.safeParse({ ...base, message: '  약 드세요 ' });
    expect(r.success && r.data.message).toBe('약 드세요');
  });

  it('CARE-R12: 간격 0·61, 횟수 0·11 거부', () => {
    expect(ok({ repeatIntervalMin: 0 })).toBe(false);
    expect(ok({ repeatIntervalMin: 61 })).toBe(false);
    expect(ok({ repeatIntervalMin: 1.5 })).toBe(false);
    expect(ok({ repeatIntervalMin: 1 })).toBe(true);
    expect(ok({ repeatIntervalMin: 60 })).toBe(true);
    expect(ok({ maxRepeats: 0 })).toBe(false);
    expect(ok({ maxRepeats: 11 })).toBe(false);
    expect(ok({ maxRepeats: 1 })).toBe(true);
    expect(ok({ maxRepeats: 10 })).toBe(true);
    const msgs = messages({ repeatIntervalMin: 0, maxRepeats: 11 });
    expect(msgs).toContain('간격은 1~60분으로 정해 주세요');
    expect(msgs).toContain('횟수는 1~10회로 정해 주세요');
  });

  it('CARE-R11: 메시지 공백만·51자 거부, 50자 허용', () => {
    expect(ok({ message: '   ' })).toBe(false);
    expect(ok({ message: '' })).toBe(false);
    expect(ok({ message: 'a'.repeat(51) })).toBe(false);
    expect(ok({ message: 'a'.repeat(50) })).toBe(true);
    // 코드포인트 기준(DB char_length와 같다). 이모지 하나는 UTF-16으로 2칸이다.
    expect(ok({ message: '😀'.repeat(50) })).toBe(true);
    expect(ok({ message: '😀'.repeat(51) })).toBe(false);
    expect(messages({ message: ' ' })).toEqual(['메시지는 1~50자로 써 주세요']);
  });

  it('CARE-R11: 예시 버튼 문구 3개는 모두 스키마 통과', () => {
    expect(CARE_MESSAGE_EXAMPLES).toEqual(['약 드세요', '식사하셨어요?', '물 드세요']);
    for (const m of CARE_MESSAGE_EXAMPLES) expect(ok({ message: m })).toBe(true);
  });

  it('CARE-R15: 허용 목록 이모지와 null은 통과, 글자·두 개 이모지는 거부', () => {
    expect(ok({ emoji: null })).toBe(true);
    expect(ok({ emoji: '💊' })).toBe(true);
    expect(ok({ emoji: '😀' })).toBe(true);
    expect(ok({ emoji: 'a' })).toBe(false);
    expect(ok({ emoji: '가' })).toBe(false);
    expect(ok({ emoji: '💊💊' })).toBe(false);
    expect(ok({ emoji: '' })).toBe(false);
    expect(ok({ emoji: ' 💊' })).toBe(false);
    expect(messages({ emoji: 'a' })).toEqual(['고를 수 없는 이모지예요']);
  });

  it('CARE-R1: 받는 사람은 uuid여야 한다', () => {
    expect(messages({ receiverId: 'abc' })).toEqual(['받는 사람을 골라 주세요']);
  });

  it('CARE-R1: 일정 필드(요일·시각)는 결과에 남지 않는다', () => {
    const r = sendCareSchema.safeParse({ ...base, days: [1], times: ['09:00'] });
    expect(r.success && Object.keys(r.data).sort()).toEqual(
      ['emoji', 'maxRepeats', 'message', 'receiverId', 'repeatIntervalMin'].sort(),
    );
  });
});

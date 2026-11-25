import { careReminderSchema } from './schema';
import { CARE_MESSAGE_EXAMPLES } from './strings';

const base = {
  receiverId: '3f1c2b0e-5d34-4c1a-9b7e-0a1b2c3d4e5f',
  days: [1, 2, 3, 4, 5, 6, 7],
  times: ['09:00'],
  repeatIntervalMin: 10,
  maxRepeats: 3,
  message: '약 드세요',
  enabled: true,
};
const ok = (o: object) => careReminderSchema.safeParse({ ...base, ...o }).success;

describe('careReminderSchema', () => {
  it('기본 입력은 통과', () => {
    expect(ok({})).toBe(true);
  });

  it('CARE-R12: 간격 0·61, 횟수 0·11 거부', () => {
    expect(ok({ repeatIntervalMin: 0 })).toBe(false);
    expect(ok({ repeatIntervalMin: 61 })).toBe(false);
    expect(ok({ repeatIntervalMin: 1 })).toBe(true);
    expect(ok({ repeatIntervalMin: 60 })).toBe(true);
    expect(ok({ maxRepeats: 0 })).toBe(false);
    expect(ok({ maxRepeats: 11 })).toBe(false);
    expect(ok({ maxRepeats: 10 })).toBe(true);
    const r = careReminderSchema.safeParse({ ...base, repeatIntervalMin: 0, maxRepeats: 11 });
    const msgs = r.success ? [] : r.error.issues.map((i) => i.message);
    expect(msgs).toContain('간격은 1~60분으로 정해 주세요');
    expect(msgs).toContain('횟수는 1~10회로 정해 주세요');
  });

  it('CARE-R11: 문구 공백만·51자 거부, 50자 허용', () => {
    expect(ok({ message: '   ' })).toBe(false);
    expect(ok({ message: 'a'.repeat(51) })).toBe(false);
    expect(ok({ message: 'a'.repeat(50) })).toBe(true);
    const r = careReminderSchema.safeParse({ ...base, message: ' ' });
    expect(r.success ? '' : r.error.issues[0]?.message).toBe('문구는 1~50자로 써 주세요');
  });

  it('CARE-R11: 이모지 50개 허용, 51개 거부', () => {
    // 코드포인트 기준(DB char_length와 같다). 이모지 하나는 UTF-16으로 2칸이다.
    expect(ok({ message: '😀'.repeat(50) })).toBe(true);
    expect(ok({ message: '😀'.repeat(51) })).toBe(false);
  });

  it('CARE-R11: 예시 버튼 문구 3개는 모두 스키마 통과', () => {
    expect(CARE_MESSAGE_EXAMPLES).toHaveLength(3);
    for (const m of CARE_MESSAGE_EXAMPLES) expect(ok({ message: m })).toBe(true);
  });

  it('CARE-R10: 요일·시각은 1개 이상, 중복과 범위 밖 거부', () => {
    expect(ok({ days: [] })).toBe(false);
    expect(ok({ days: [1, 1] })).toBe(false);
    expect(ok({ days: [0] })).toBe(false);
    expect(ok({ days: [8] })).toBe(false);
    expect(ok({ times: [] })).toBe(false);
    expect(ok({ times: ['09:00', '09:00'] })).toBe(false);
    expect(ok({ times: ['9:00'] })).toBe(false);
    expect(ok({ times: ['24:00'] })).toBe(false);
    expect(ok({ times: ['09:00', '21:30'] })).toBe(true);
  });

  it('CARE-R10: times 11개 거부, 10개 허용', () => {
    const hours = (n: number) => Array.from({ length: n }, (_, i) => `${String(i + 8).padStart(2, '0')}:00`);
    expect(ok({ times: hours(11) })).toBe(false);
    expect(ok({ times: hours(10) })).toBe(true);
  });

  it('받는 사람은 uuid여야 한다', () => {
    expect(ok({ receiverId: 'abc' })).toBe(false);
  });
});

import cases from '@/supabase/tests/fixtures/day-key-cases.json';

import { addDays, currentDayKey, dayKeyOf, dayKeyStart } from './index';

describe('dayKeyOf (앱·DB 공용 케이스)', () => {
  it.each(cases)('REC-R8: $name', ({ captured_at, day_key }) => {
    expect(dayKeyOf(new Date(captured_at))).toBe(day_key);
  });
});

describe('보조 함수', () => {
  it('REC-R8: currentDayKey는 넘긴 시각 기준', () => {
    expect(currentDayKey(new Date('2026-11-22T18:59:00Z'))).toBe('2026-11-22');
  });
  it('addDays는 연말·윤년 넘김을 처리한다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-11-23', -23)).toBe('2026-10-31');
  });
  it('dayKeyStart는 그날 KST 04:00', () => {
    expect(dayKeyStart('2026-11-23').toISOString()).toBe('2026-11-22T19:00:00.000Z');
  });
});

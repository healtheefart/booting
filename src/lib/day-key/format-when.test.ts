import { formatWhen } from './index';

const KST = (iso: string) => new Date(`${iso}+09:00`);

describe('formatWhen', () => {
  it('REC-R7: 오늘이면 "오늘 오후 3시 20분"처럼 알려 준다', () => {
    expect(formatWhen(KST('2026-11-25T15:20:00'), KST('2026-11-25T10:00:00'))).toBe('오늘 오후 3시 20분');
  });

  it('REC-R7: 정각은 분을 뺀다, 다음 날 새벽 4시는 "내일 오전 4시"', () => {
    expect(formatWhen(KST('2026-11-26T04:00:00'), KST('2026-11-25T10:00:00'))).toBe('내일 오전 4시');
  });

  it('REC-R7: 자정 직후는 오전 12시, 정오는 오후 12시', () => {
    expect(formatWhen(KST('2026-11-26T00:05:00'), KST('2026-11-25T23:00:00'))).toBe('내일 오전 12시 5분');
    expect(formatWhen(KST('2026-11-25T12:00:00'), KST('2026-11-25T09:00:00'))).toBe('오늘 오후 12시');
  });

  it('REC-R7: 이틀 이상 뒤면 날짜로 알려 준다', () => {
    expect(formatWhen(KST('2026-11-28T09:30:00'), KST('2026-11-25T09:00:00'))).toBe('11월 28일 오전 9시 30분');
  });
});

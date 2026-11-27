import { metricLabel, splitOverBudget, statsLines } from './format';
import type { RankingRow } from './types';

const row = (p: Partial<RankingRow> = {}): RankingRow => ({
  userId: 'u',
  rank: 1,
  days: 0,
  streak: 0,
  rate: null,
  total: null,
  spent: null,
  remaining: null,
  remainingRatio: null,
  overBudget: false,
  ...p,
});

describe('metricLabel', () => {
  it('RANK-R2: 인증형은 달성률과 연속 기록', () => {
    expect(metricLabel('proof', row({ rate: 0.4, streak: 3 }))).toBe('달성 40% · 연속 3일');
    expect(metricLabel('proof', row())).toBe('달성 0% · 연속 0일');
  });
  it('RANK-R3: 누적형은 값과 단위', () => {
    expect(metricLabel('accumulate', row({ total: 32.5 }), 'km')).toBe('32.5 km');
    expect(metricLabel('accumulate', row({ total: 1200 }), '원')).toBe('₩1,200');
    expect(metricLabel('accumulate', row({ total: 7 }))).toBe('7');
    expect(metricLabel('accumulate', row())).toBe('0');
  });
  it('RANK-R4/R9: 예산형은 남은 비율, 초과면 초과액', () => {
    expect(metricLabel('budget', row({ remainingRatio: 0.62, remaining: 6200 }))).toBe('남은 예산 62%');
    expect(metricLabel('budget', row())).toBe('남은 예산 0%');
    expect(metricLabel('budget', row({ overBudget: true, remaining: -3000, remainingRatio: -0.3 }))).toBe(
      '예산 초과 ₩3,000',
    );
    expect(metricLabel('budget', row({ overBudget: true }))).toBe('예산 초과 ₩0');
  });
});

describe('splitOverBudget', () => {
  it('RANK-R9: 예산 안과 초과로 나누고 순서를 지킨다', () => {
    const rows = [
      row({ userId: 'a' }),
      row({ userId: 'b' }),
      row({ userId: 'c', overBudget: true }),
      row({ userId: 'd', overBudget: true }),
    ];
    const { within, over } = splitOverBudget(rows);
    expect(within.map((r) => r.userId)).toEqual(['a', 'b']);
    expect(over.map((r) => r.userId)).toEqual(['c', 'd']);
  });
});

describe('statsLines', () => {
  const s = { progress: '달성 40%', streak: 3, days: 4, spent: 3500 };
  it('RANK-R1: 타입별 개인 통계', () => {
    expect(statsLines('proof', s)).toEqual(['달성 40%', '연속 3일', '기록한 날 4일']);
    expect(statsLines('accumulate', { ...s, progress: '32.5 / 100 km' })).toEqual(['32.5 / 100 km', '기록한 날 4일']);
    expect(statsLines('budget', { ...s, progress: '남은 예산 ₩6,500' })).toEqual(['사용 ₩3,500', '남은 예산 ₩6,500']);
    expect(statsLines('budget', { ...s, spent: null, progress: 'x' })[0]).toBe('사용 ₩0');
  });
});

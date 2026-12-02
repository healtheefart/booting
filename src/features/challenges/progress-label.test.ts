import { formatNumber, formatProgress, progressFill } from './progress-label';

const row = { rate: null, remaining: null, total: null };

describe('formatProgress', () => {
  it('CHL-R7: 인증형은 달성률(%)', () => {
    expect(formatProgress('proof', { ...row, rate: 0.4 })).toBe('달성 40%');
  });

  it('CHL-R7: 달성률은 내림해서 다 채우기 전에는 100%가 되지 않는다', () => {
    expect(formatProgress('proof', { ...row, rate: 0.999 })).toBe('달성 99%');
    expect(formatProgress('proof', { ...row, rate: 1 / 3 })).toBe('달성 33%');
    expect(formatProgress('proof', { ...row, rate: 0.29 })).toBe('달성 29%');
  });

  it('CHL-R7: 진행률이 없으면 0%', () => {
    expect(formatProgress('proof', row)).toBe('달성 0%');
  });

  it('CHL-R8: 예산형은 남은 예산', () => {
    expect(formatProgress('budget', { ...row, remaining: 12000 })).toBe('남은 예산 ₩12,000');
    expect(formatProgress('budget', { ...row, remaining: 0 })).toBe('남은 예산 ₩0');
  });

  it('CHL-R8: 남은 예산이 음수면 초과', () => {
    expect(formatProgress('budget', { ...row, remaining: -3000 })).toBe('초과 ₩3,000');
  });

  it('CHL-R9: 누적형은 누적값 / 목표와 단위', () => {
    expect(formatProgress('accumulate', { ...row, total: 32.5, goal_value: 100, unit: 'km' })).toBe('32.5 / 100 km');
    expect(formatProgress('accumulate', { ...row, total: 1200, goal_value: 10000, unit: null })).toBe('1,200 / 10,000');
  });

  it('CHL-R9: 누적형 단위가 원이면 ₩를 앞에 붙인다', () => {
    expect(formatProgress('accumulate', { ...row, total: 4500, goal_value: 100000, unit: '원' })).toBe(
      '₩4,500 / ₩100,000',
    );
  });

  it('CHL-R9: 누적값이 없으면 0', () => {
    expect(formatProgress('accumulate', { ...row, goal_value: 100, unit: 'km' })).toBe('0 / 100 km');
  });
});

describe('formatNumber', () => {
  it('CHL-R9: 천 단위 쉼표와 소수 둘째 자리까지', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(1234.567)).toBe('1,234.57');
    expect(formatNumber(-4500)).toBe('-4,500');
    expect(formatNumber(999)).toBe('999');
  });
});

describe('progressFill', () => {
  const base = { rate: null, remaining: null, total: null, spent: null, goal_value: null, budget_amount: null };

  it('CHL-R7: 인증형은 달성률을 그대로 채움으로 쓴다', () => {
    expect(progressFill('proof', { ...base, rate: 0.4 })).toBeCloseTo(0.4);
  });

  it('CHL-R8: 예산형은 쓴 양 / 예산', () => {
    expect(progressFill('budget', { ...base, spent: 3000, budget_amount: 12000 })).toBeCloseTo(0.25);
  });

  it('CHL-R9: 누적형은 합계 / 목표', () => {
    expect(progressFill('accumulate', { ...base, total: 25, goal_value: 100 })).toBeCloseTo(0.25);
  });

  it('값이 비어 있으면 0', () => {
    expect(progressFill('proof', base)).toBe(0);
    expect(progressFill('budget', base)).toBe(0);
    expect(progressFill('accumulate', base)).toBe(0);
  });
});

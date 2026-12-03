import { dayFillLevel } from './fill-level';

describe('my-records fill-level', () => {
  it('디자인: dayFillLevel은 0개 0, 최대치 3, 사이 값은 1~3', () => {
    expect(dayFillLevel(0, 5)).toBe(0);
    expect(dayFillLevel(1, 5)).toBe(1);
    expect(dayFillLevel(3, 5)).toBe(2);
    expect(dayFillLevel(5, 5)).toBe(3);
    expect(dayFillLevel(9, 5)).toBe(3);
    expect(dayFillLevel(2, 0)).toBe(1);
  });
});

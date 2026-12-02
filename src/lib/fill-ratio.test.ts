import { fillRatio } from './fill-ratio';

describe('fillRatio', () => {
  it('디자인: fillRatio는 0~1로 자르고 goal 0 이하·NaN이면 0', () => {
    expect(fillRatio(3, 10)).toBeCloseTo(0.3);
    expect(fillRatio(10, 10)).toBe(1);
    expect(fillRatio(12, 10)).toBe(1);
    expect(fillRatio(0, 10)).toBe(0);
    expect(fillRatio(-1, 10)).toBe(0);
    expect(fillRatio(5, 0)).toBe(0);
    expect(fillRatio(5, -3)).toBe(0);
    expect(fillRatio(NaN, 10)).toBe(0);
    expect(fillRatio(5, NaN)).toBe(0);
    expect(fillRatio(Infinity, 10)).toBe(0);
    expect(fillRatio(5, Infinity)).toBe(0);
  });
});

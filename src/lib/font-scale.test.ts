import { baseScale, COMPACT_TEXT_SCALE, isCompactText, textStyle, totalTextScale } from './font-scale';

describe('font-scale', () => {
  it('SOC-R8: 꺼짐 16 → fontSize 16, max 2.0', () => {
    expect(baseScale(false)).toBe(1);
    expect(textStyle(16, false)).toEqual({ fontSize: 16, maxFontSizeMultiplier: 2 });
  });

  it('SOC-R8: 켜짐 16 → 20.8, max 약 1.538(최종 2.0배 상한)', () => {
    expect(baseScale(true)).toBe(1.3);
    const s = textStyle(16, true);
    expect(s.fontSize).toBeCloseTo(20.8, 5);
    expect(s.maxFontSizeMultiplier).toBeCloseTo(1.538, 3);
    // OS 배율을 최대로 곱해도 기본 크기의 2.0배를 넘지 않는다.
    expect(16 * baseScale(true) * s.maxFontSizeMultiplier).toBeCloseTo(32, 5);
  });

  it('#307: 최종 글씨 배율은 앱 배율 × OS 배율이고 2.0을 넘지 않는다', () => {
    expect(totalTextScale(1, 1)).toBe(1);
    expect(totalTextScale(1.3, 1.2)).toBeCloseTo(1.56, 5);
    expect(totalTextScale(1.3, 2)).toBe(2);
  });

  it('#307: 최종 배율이 1.5 이상이면 짧은 안내(한 줄 배너, 짧은 입력 안내)를 쓴다', () => {
    expect(COMPACT_TEXT_SCALE).toBe(1.5);
    expect(isCompactText(1, 1)).toBe(false);
    expect(isCompactText(1.3, 1)).toBe(false);
    expect(isCompactText(1, 1.49)).toBe(false);
    expect(isCompactText(1, 1.5)).toBe(true);
    expect(isCompactText(1.3, 1.2)).toBe(true);
    expect(isCompactText(1, 2)).toBe(true);
  });
});

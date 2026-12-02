import { MAX_TOTAL_SCALE, LARGE_TEXT_SCALE } from '../font-scale';
import { textVariantStyle, typeScale, type TextVariant } from './typography';

const variants = Object.keys(typeScale) as TextVariant[];

describe('typography', () => {
  it('SOC-R8: textVariantStyle은 앱 배율을 곱하고 maxFontSizeMultiplier는 2.0/배율', () => {
    for (const scale of [1, LARGE_TEXT_SCALE]) {
      for (const v of variants) {
        const s = textVariantStyle(v, scale);
        expect(s.fontSize).toBeCloseTo(typeScale[v].size * scale, 5);
        expect(s.lineHeight).toBeCloseTo(typeScale[v].lineHeight * scale, 5);
        expect(s.fontWeight).toBe(typeScale[v].weight);
        expect(s.maxFontSizeMultiplier).toBeCloseTo(MAX_TOTAL_SCALE / scale, 5);
        // OS 배율을 최대로 곱해도 기본 크기의 2.0배를 넘지 않는다.
        expect(s.fontSize * s.maxFontSizeMultiplier).toBeCloseTo(typeScale[v].size * MAX_TOTAL_SCALE, 5);
      }
    }
  });

  it('QUALITY: body 글씨는 지금 기본 16보다 작지 않음', () => {
    expect(typeScale.body.size).toBeGreaterThanOrEqual(16);
  });

  it('디자인: lineHeight는 fontSize보다 큼', () => {
    for (const v of variants) expect(typeScale[v].lineHeight).toBeGreaterThan(typeScale[v].size);
  });
});

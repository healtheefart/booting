import { MAX_TOTAL_SCALE, LARGE_TEXT_SCALE } from '../font-scale';
import { BRAND_FONT, resolveFont } from './fonts';
import { textVariantStyle, typeScale, type TextVariant } from './typography';

const variants = Object.keys(typeScale) as TextVariant[];

describe('typography', () => {
  it('SOC-R8: textVariantStyle은 앱 배율을 곱하고 maxFontSizeMultiplier는 2.0/배율', () => {
    for (const scale of [1, LARGE_TEXT_SCALE]) {
      for (const v of variants) {
        const s = textVariantStyle(v, scale);
        expect(s.fontSize).toBeCloseTo(typeScale[v].size * scale, 5);
        expect(s.lineHeight).toBeCloseTo(typeScale[v].lineHeight * scale, 5);
        expect(s.fontFamily).toBe(resolveFont(typeScale[v].weight).fontFamily);
        expect(s.maxFontSizeMultiplier).toBeCloseTo(MAX_TOTAL_SCALE / scale, 5);
        // OS 배율을 최대로 곱해도 기본 크기의 2.0배를 넘지 않는다.
        expect(s.fontSize * s.maxFontSizeMultiplier).toBeCloseTo(typeScale[v].size * MAX_TOTAL_SCALE, 5);
      }
    }
  });

  it('M10: typeScale - display 34/42 700, title 24/32 700, heading 18/24 700, body 17/25 400, label 16/22 600, caption 14/20 500', () => {
    expect(typeScale).toEqual({
      display: { size: 34, lineHeight: 42, weight: '700' },
      title: { size: 24, lineHeight: 32, weight: '700' },
      heading: { size: 18, lineHeight: 24, weight: '700' },
      body: { size: 17, lineHeight: 25, weight: '400' },
      label: { size: 16, lineHeight: 22, weight: '600' },
      caption: { size: 14, lineHeight: 20, weight: '500' },
    });
  });

  it('M10: textVariantStyle은 굵기에 맞는 브랜드 글꼴 이름을 돌려주고 fontWeight는 normal', () => {
    expect(textVariantStyle('display', 1)).toMatchObject({ fontFamily: BRAND_FONT.bold, fontWeight: 'normal' });
    expect(textVariantStyle('label', 1)).toMatchObject({ fontFamily: BRAND_FONT.semibold, fontWeight: 'normal' });
    expect(textVariantStyle('body', 1)).toMatchObject({ fontFamily: BRAND_FONT.regular, fontWeight: 'normal' });
    expect(textVariantStyle('caption', 1.3)).toMatchObject({ fontFamily: BRAND_FONT.regular, fontWeight: 'normal' });
  });

  it('QUALITY: body 글씨는 지금 기본 16보다 작지 않음', () => {
    expect(typeScale.body.size).toBeGreaterThanOrEqual(16);
  });

  it('디자인: lineHeight는 fontSize보다 큼', () => {
    for (const v of variants) expect(typeScale[v].lineHeight).toBeGreaterThan(typeScale[v].size);
  });
});

// 글씨 단계(R-07, ADR-0041). 브랜드 글꼴(Wanted Sans)을 쓰고, 크기는 큰 글씨 모드 배율과 최종 2.0배 상한(SOC-R8)을 거친다.
import { scaledTextStyle } from '../font-scale';
import { resolveFont } from './fonts';

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';

export const typeScale: Record<
  TextVariant,
  { size: number; lineHeight: number; weight: '400' | '500' | '600' | '700' }
> = {
  display: { size: 34, lineHeight: 42, weight: '700' },
  title: { size: 24, lineHeight: 32, weight: '700' },
  heading: { size: 18, lineHeight: 24, weight: '700' },
  body: { size: 17, lineHeight: 25, weight: '400' },
  label: { size: 16, lineHeight: 22, weight: '600' },
  // 500은 Regular 파일로 그린다(글꼴은 세 굵기만 넣음).
  caption: { size: 14, lineHeight: 20, weight: '500' },
};

/**
 * 글씨 단계에 앱 배율(1 또는 1.3)을 곱한 스타일. maxFontSizeMultiplier는 2.0/배율이다.
 * 굵기는 글꼴 이름(fontFamily)으로 정하고 fontWeight는 'normal'이다.
 */
export function textVariantStyle(
  variant: TextVariant,
  scale: number,
): { fontSize: number; lineHeight: number; fontFamily: string; fontWeight: 'normal'; maxFontSizeMultiplier: number } {
  const { size, lineHeight, weight } = typeScale[variant];
  const { fontSize, maxFontSizeMultiplier } = scaledTextStyle(size, scale);
  return { fontSize, lineHeight: lineHeight * scale, ...resolveFont(weight), maxFontSizeMultiplier };
}

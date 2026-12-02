// 글씨 단계(R-07). 시스템 글꼴을 쓰고, 크기는 큰 글씨 모드 배율과 최종 2.0배 상한(SOC-R8)을 거친다.
import { scaledTextStyle } from '../font-scale';

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';

export const typeScale: Record<
  TextVariant,
  { size: number; lineHeight: number; weight: '400' | '500' | '600' | '700' }
> = {
  display: { size: 32, lineHeight: 40, weight: '700' },
  title: { size: 24, lineHeight: 32, weight: '700' },
  heading: { size: 20, lineHeight: 28, weight: '600' },
  body: { size: 17, lineHeight: 26, weight: '400' },
  label: { size: 16, lineHeight: 22, weight: '600' },
  caption: { size: 14, lineHeight: 20, weight: '400' },
};

/** 글씨 단계에 앱 배율(1 또는 1.3)을 곱한 스타일. maxFontSizeMultiplier는 2.0/배율이다. */
export function textVariantStyle(
  variant: TextVariant,
  scale: number,
): { fontSize: number; lineHeight: number; fontWeight: string; maxFontSizeMultiplier: number } {
  const { size, lineHeight, weight } = typeScale[variant];
  const { fontSize, maxFontSizeMultiplier } = scaledTextStyle(size, scale);
  return { fontSize, lineHeight: lineHeight * scale, fontWeight: weight, maxFontSizeMultiplier };
}

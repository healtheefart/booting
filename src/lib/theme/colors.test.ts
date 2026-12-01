import { contrastRatio } from './contrast';
import { lightColors, textPairs, type ColorRoles } from './colors';

describe('colors', () => {
  it('QUALITY: textPairs의 모든 글자·배경 조합은 대비 4.5:1 이상', () => {
    expect(textPairs.length).toBeGreaterThan(0);
    for (const [fg, bg] of textPairs) {
      const ratio = contrastRatio(lightColors[fg], lightColors[bg]);
      if (ratio < 4.5) throw new Error(`${fg}/${bg} 대비 ${ratio.toFixed(2)}`);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('QUALITY: text·textMuted·onAccent·danger·onDanger·kakaoText가 모두 textPairs에 글자로 들어 있음', () => {
    const foregrounds = new Set(textPairs.map(([fg]) => fg));
    const required: (keyof ColorRoles)[] = ['text', 'textMuted', 'onAccent', 'danger', 'onDanger', 'kakaoText'];
    for (const role of required) expect(foregrounds.has(role)).toBe(true);
  });

  it('디자인: 모든 색 역할은 #rrggbb 값', () => {
    for (const value of Object.values(lightColors)) expect(value).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('QUALITY: 쌓인 기록 채움(fill)은 배경 위 그래픽 대비 3:1 이상', () => {
    expect(contrastRatio(lightColors.fill, lightColors.background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightColors.fill, lightColors.surface)).toBeGreaterThanOrEqual(3);
  });
});

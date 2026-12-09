import { contrastRatio } from './contrast';
import { cameraColors, lightColors, textPairs, type ColorRoles } from './colors';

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

  it('M10: textPairs에 브랜드·틴트·보조 글 조합이 들어 있음', () => {
    const has = (fg: keyof ColorRoles, bg: keyof ColorRoles) => textPairs.some(([f, b]) => f === fg && b === bg);
    const required: [keyof ColorRoles, keyof ColorRoles][] = [
      ['onBrand', 'brand'],
      ['text', 'tintBlue'],
      ['text', 'tintCoral'],
      ['text', 'tintSun'],
      ['textMuted', 'surface'],
      ['textMuted', 'background'],
      ['onAccent', 'accent'],
    ];
    for (const [fg, bg] of required) expect(has(fg, bg)).toBe(true);
  });

  it('M10: 로고 색 - text와 accent는 #192C48, brand는 #2F6FED', () => {
    expect(lightColors.text).toBe('#192C48');
    expect(lightColors.accent).toBe('#192C48');
    expect(lightColors.brand).toBe('#2F6FED');
  });

  it('M10: accentSoft는 tintBlue와 같은 값', () => {
    expect(lightColors.accentSoft).toBe(lightColors.tintBlue);
  });

  it('QUALITY: 그래픽 색 fill·record·brand는 background·surface 대비 3:1 이상', () => {
    for (const role of ['fill', 'record', 'brand'] as const) {
      for (const bg of ['background', 'surface'] as const) {
        expect(contrastRatio(lightColors[role], lightColors[bg])).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('M10: sparkle은 textPairs에 글자로 들어가지 않음', () => {
    expect(textPairs.some(([fg]) => fg === 'sparkle')).toBe(false);
  });

  it('디자인: 모든 색 역할은 #rrggbb 값', () => {
    for (const value of Object.values(lightColors)) expect(value).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('QUALITY: 쌓인 기록 채움(fill)은 배경 위 그래픽 대비 3:1 이상', () => {
    expect(contrastRatio(lightColors.fill, lightColors.background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightColors.fill, lightColors.surface)).toBeGreaterThanOrEqual(3);
  });

  it('QUALITY: 카메라 위 흰 글자는 가장 밝은 화면(흰색) 위 어둠막에서도 대비 4.5:1 이상(R-09)', () => {
    // #rrggbbaa 어둠막을 흰 바탕 위에 겹친 색을 만든다
    const over = (overlay: string, base: string) => {
      const ch = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
      const alpha = ch(overlay, 3) / 255;
      const mix = [0, 1, 2].map((i) => Math.round(ch(overlay, i) * alpha + ch(base, i) * (1 - alpha)));
      return `#${mix.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    };
    expect(cameraColors.scrim).toMatch(/^#[0-9A-F]{8}$/);
    expect(contrastRatio(cameraColors.onCamera, over(cameraColors.scrim, '#FFFFFF'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(cameraColors.onCamera, cameraColors.stage)).toBeGreaterThanOrEqual(4.5);
  });
});

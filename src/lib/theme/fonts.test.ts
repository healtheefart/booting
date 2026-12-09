import { BRAND_FONT, brandFontAssets, fontsReady, resolveFont } from './fonts';

describe('fonts', () => {
  it('M10: resolveFont는 굵기를 글꼴 이름으로 바꾸고 fontWeight는 normal', () => {
    for (const w of ['400', '500', 'normal'] as const) {
      expect(resolveFont(w)).toEqual({ fontFamily: BRAND_FONT.regular, fontWeight: 'normal' });
    }
    expect(resolveFont('600')).toEqual({ fontFamily: BRAND_FONT.semibold, fontWeight: 'normal' });
    for (const w of ['700', 'bold'] as const) {
      expect(resolveFont(w)).toEqual({ fontFamily: BRAND_FONT.bold, fontWeight: 'normal' });
    }
  });

  it('M10: 글꼴 불러오기가 실패해도 fontsReady는 true', () => {
    expect(fontsReady(false, new Error('불러오기 실패'))).toBe(true);
    expect(fontsReady(true, null)).toBe(true);
  });

  it('M10: 불러오는 중이면 fontsReady는 false', () => {
    expect(fontsReady(false, null)).toBe(false);
  });

  it('M10: brandFontAssets 키는 BRAND_FONT 값 세 개', () => {
    expect(Object.keys(brandFontAssets).sort()).toEqual(Object.values(BRAND_FONT).sort());
    // 저장소의 파일을 require하면 번들 자산 번호(숫자)다. 외부 URL 문자열이면 실패한다.
    for (const asset of Object.values(brandFontAssets)) expect(typeof asset).toBe('number');
  });
});

import { contrastRatio } from './contrast';

describe('contrast', () => {
  it('QUALITY: contrastRatio는 #000·#fff 21, 같은 색 1, #777·#fff 약 4.48', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#1F6B57', '#1F6B57')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777', '#fff')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  it('QUALITY: 잘못된 색 문자열은 오류', () => {
    expect(() => contrastRatio('red', '#fff')).toThrow();
    expect(() => contrastRatio('#12345', '#fff')).toThrow();
  });
});

import { EMOJI_FONT_FAMILY, emojiFontFamily } from './emoji-font';

describe('emojiFontFamily', () => {
  it('CHL-R14: Android 8.1(API 27) 이하에서는 포함한 이모지 글꼴을 쓴다', () => {
    expect(emojiFontFamily('android', 24)).toBe(EMOJI_FONT_FAMILY);
    expect(emojiFontFamily('android', 26)).toBe(EMOJI_FONT_FAMILY);
    expect(emojiFontFamily('android', 27)).toBe(EMOJI_FONT_FAMILY);
  });

  it('CHL-R14: Android 9(API 28) 이상은 시스템 글꼴을 쓴다', () => {
    expect(emojiFontFamily('android', 28)).toBeUndefined();
    expect(emojiFontFamily('android', 34)).toBeUndefined();
  });

  it('CHL-R14: iOS와 웹은 시스템 글꼴을 쓴다(버전이 문자열이어도)', () => {
    expect(emojiFontFamily('ios', '17.0')).toBeUndefined();
    expect(emojiFontFamily('ios', 17)).toBeUndefined();
    expect(emojiFontFamily('web', 0)).toBeUndefined();
  });

  it('CHL-R14: Android 버전이 숫자가 아니면 시스템 글꼴을 쓴다', () => {
    expect(emojiFontFamily('android', 'x')).toBeUndefined();
  });
});

/**
 * @jest-environment node
 */
import { compareVersion, MAX_EMOJI_VERSION, selectAllowedEmojis } from './build-emoji-allowlist';

const data = {
  '💪': { emoji_version: '0.6' },
  '🥱': { emoji_version: '12.0' },
  '🫨': { emoji_version: '15.0' },
  '🐦‍🔥': { emoji_version: '15.1' },
  '🫩': { emoji_version: '16.0' },
  '💪🏽': { emoji_version: '1.0' },
};

describe('selectAllowedEmojis', () => {
  it('CHL-R14: 상한은 Emoji 11.0이다', () => {
    expect(MAX_EMOJI_VERSION).toBe('11.0');
    expect(selectAllowedEmojis(data, MAX_EMOJI_VERSION)).toEqual(['💪']);
  });

  it('CHL-R14: Emoji 15.0 이하만 남긴다', () => {
    expect(selectAllowedEmojis(data, '15.0')).toEqual(['💪', '🥱', '🫨']);
  });

  it('CHL-R14: 피부색 변형은 뺀다', () => {
    expect(selectAllowedEmojis(data, '15.0')).not.toContain('💪🏽');
  });

  it('CHL-R14: 버전은 숫자로 비교한다(15.0 > 2.0)', () => {
    expect(compareVersion('15.0', '2.0')).toBeGreaterThan(0);
    expect(compareVersion('0.6', '0.7')).toBeLessThan(0);
    expect(compareVersion('15.0', '15.0')).toBe(0);
    expect(compareVersion('15.1', '15.0')).toBeGreaterThan(0);
  });
});

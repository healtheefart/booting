import { isAllowedEmoji } from './emoji';
import { EMOJI_ALLOWLIST } from './emoji-allowlist';

describe('isAllowedEmoji', () => {
  it("CHL-R14: '💪' 허용", () => {
    expect(isAllowedEmoji('💪')).toBe(true);
  });

  it("CHL-R14: 피부색 변형 '💪🏽' 거부", () => {
    expect(isAllowedEmoji('💪🏽')).toBe(false);
  });

  it("CHL-R14: 이모지가 아닌 'ab'와 빈 값 거부", () => {
    expect(isAllowedEmoji('ab')).toBe(false);
    expect(isAllowedEmoji('')).toBe(false);
  });

  it('CHL-R14: 이모지 2개는 거부(그래프림 1개만)', () => {
    expect(isAllowedEmoji('💪💪')).toBe(false);
    expect(isAllowedEmoji('💪 ')).toBe(false);
  });

  it("CHL-R14: Emoji 11.0 '🥰' 허용, 12.0 '🥱'·15.0 '🫨' 거부", () => {
    expect(isAllowedEmoji('🥰')).toBe(true);
    expect(isAllowedEmoji('🥱')).toBe(false);
    expect(isAllowedEmoji('🫨')).toBe(false);
  });

  it('CHL-R14: ZWJ 조합 이모지도 목록에 있으면 허용', () => {
    expect(isAllowedEmoji('👨‍👩‍👧‍👦')).toBe(true);
    expect(isAllowedEmoji('❤️')).toBe(true);
  });
});

describe('EMOJI_ALLOWLIST', () => {
  it('CHL-R14: 모든 항목이 그래프림 1개', () => {
    const seg = new Intl.Segmenter('ko', { granularity: 'grapheme' });
    const bad = EMOJI_ALLOWLIST.filter((e) => [...seg.segment(e)].length !== 1);
    expect(bad).toEqual([]);
  });

  it('CHL-R14: 모든 항목이 DB 상한 16자(char_length) 이내', () => {
    expect(EMOJI_ALLOWLIST.filter((e) => [...e].length > 16)).toEqual([]);
  });

  it('CHL-R14: 피부색 수식 문자가 들어간 항목이 없다', () => {
    expect(EMOJI_ALLOWLIST.filter((e) => /[\u{1F3FB}-\u{1F3FF}]/u.test(e))).toEqual([]);
  });

  it('CHL-R14: 이모지 고르기(rn-emoji-keyboard) 기본 데이터와 허용 목록이 같다(고를 수 있는 것 = 저장할 수 있는 것)', () => {
    const categories: { data: { emoji: string }[] }[] = require('rn-emoji-keyboard/src/assets/emojis.json');
    const picker = categories.flatMap((c) => c.data.map((e) => e.emoji));
    expect(picker.filter((e) => !isAllowedEmoji(e))).toEqual([]);
    expect(new Set(picker).size).toBe(EMOJI_ALLOWLIST.length);
  });

  it('CHL-R14: 이모지 고르기 부품은 React Native에서 빠진 InteractionManager를 쓰지 않는다(릴리스 빌드에서 열면 앱이 종료됨)', () => {
    const fs: typeof import('fs') = require('fs');
    const path: typeof import('path') = require('path');
    const root = path.dirname(require.resolve('rn-emoji-keyboard/package.json'));
    const files = [
      'src/components/EmojiCategory.tsx',
      'lib/module/components/EmojiCategory.js',
      'lib/commonjs/components/EmojiCategory.js',
    ];
    const using = files.filter((f) =>
      /InteractionManager\s*\.|\{\s*InteractionManager\s*\}/.test(fs.readFileSync(path.join(root, f), 'utf8')),
    );
    expect(using).toEqual([]);
  });
});

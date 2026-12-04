import { keepHangulWords, WORD_JOINER } from './line-break';

// #245: Android는 한글을 글자 단위로 줄을 바꾼다. 단어 안 글자 사이에 줄바꿈 금지 문자를 넣어 단어 단위로 바꾸게 한다.
const J = WORD_JOINER;

describe('keepHangulWords', () => {
  it('줄바꿈 금지 문자는 U+2060(WORD JOINER)이다', () => {
    expect(WORD_JOINER).toBe('⁠');
  });

  it('한글 단어 안 글자 사이에만 넣고 띄어쓰기에서는 줄을 바꿀 수 있게 둔다', () => {
    expect(keepHangulWords('세 번까지 찍어요')).toBe(`세 번${J}까${J}지 찍${J}어${J}요`);
  });

  it('한글 옆에 붙은 숫자·영문도 한 단어로 묶는다', () => {
    expect(keepHangulWords('3초 OK야')).toBe(`3${J}초 O${J}K${J}야`);
  });

  it('문장부호와 이모지는 건드리지 않는다', () => {
    expect(keepHangulWords('좋아요! 👍🏻')).toBe(`좋${J}아${J}요! 👍🏻`);
  });

  it('한글이 없는 글자는 그대로 둔다', () => {
    expect(keepHangulWords('abc 123')).toBe('abc 123');
  });

  it('줄바꿈(\\n)은 그대로 남긴다', () => {
    expect(keepHangulWords('다음.\n그다음')).toBe(`다${J}음.\n그${J}다${J}음`);
  });

  it('두 번 적용해도 같은 결과다', () => {
    const once = keepHangulWords('알림 꺼짐');
    expect(keepHangulWords(once)).toBe(once);
  });

  it('빈 문자열은 빈 문자열이다', () => {
    expect(keepHangulWords('')).toBe('');
  });
});

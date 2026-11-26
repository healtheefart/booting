import { socialStrings as s } from './strings';

describe('socialStrings', () => {
  it('SOC-R1: 리액션 접근성 이름에 개수와 내 상태를 담는다', () => {
    expect(s.reactionLabel('하트', 3, true)).toBe('하트, 3개, 내가 누름');
    expect(s.reactionLabel('하트', 0, false)).toBe('하트, 0개');
  });
  it('SOC-R2: 댓글 열기 문구는 개수를 반영한다', () => {
    expect(s.openComments(null)).toBe('댓글');
    expect(s.openComments(0)).toBe('댓글');
    expect(s.openComments(4)).toBe('댓글 4');
    expect(s.openCommentsLabel(null)).toBe('댓글 열기');
    expect(s.openCommentsLabel(4)).toBe('댓글 4개, 열기');
  });
  it('SOC-R2: 글자 수 문구', () => {
    expect(s.counter(12)).toBe('12자 남음');
    expect(s.counterLabel(12)).toBe('12자 더 쓸 수 있어요');
  });
});

import { socialStrings as s } from './strings';

describe('socialStrings', () => {
  it('SOC-R1: 리액션 접근성 이름에 개수와 내 상태를 담는다', () => {
    expect(s.reactionLabel('하트', 3, true)).toBe('하트, 3개, 내가 누름');
    expect(s.reactionLabel('하트', 0, false)).toBe('하트, 0개');
  });
  it('SOC-R1: 메시지 칩·진입점 문구', () => {
    expect(s.chipLabel('하트', 3, true)).toBe('하트, 3개, 내가 누름. 누르면 취소');
    expect(s.chipLabel('하트', 3, false)).toBe('하트, 3개. 누르면 나도 남김');
    expect(s.messageReactionsOpen).toBe('반응');
    expect(s.actionReact).toBe('반응 남기기');
  });
});

import { parseReactionRows } from './parsers';

describe('social parsers', () => {
  it('SOC-R1: 리액션 행을 좁힌다', () => {
    expect(parseReactionRows([{ kind: 'heart', user_id: 'u1' }])).toEqual([{ kind: 'heart', user_id: 'u1' }]);
    expect(parseReactionRows(null)).toEqual([]);
    expect(() => parseReactionRows([{ kind: 1 }])).toThrow();
  });
});

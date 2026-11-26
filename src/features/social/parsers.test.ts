import { parseCommentRows, parseNicknameRows, parseReactionRows } from './parsers';

describe('social parsers', () => {
  it('SOC-R1: 리액션 행을 좁힌다', () => {
    expect(parseReactionRows([{ kind: 'heart', user_id: 'u1' }])).toEqual([{ kind: 'heart', user_id: 'u1' }]);
    expect(parseReactionRows(null)).toEqual([]);
    expect(() => parseReactionRows([{ kind: 1 }])).toThrow();
  });
  it('SOC-R2: 댓글 행을 좁힌다', () => {
    const row = { id: 'c1', user_id: null, author_deleted: true, body: '안녕', created_at: '2026-11-25T01:00:00Z' };
    expect(parseCommentRows([row])).toEqual([row]);
    expect(parseCommentRows(undefined)).toEqual([]);
  });
  it('SOC-R2: 닉네임 행을 id→닉네임 표로 만든다', () => {
    expect(
      parseNicknameRows([
        { id: 'u1', nickname: '하늘' },
        { id: 'u2', nickname: null },
      ]),
    ).toEqual({ u1: '하늘', u2: null });
    expect(parseNicknameRows(null)).toEqual({});
  });
});

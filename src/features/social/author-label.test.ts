import { authorLabel } from './author-label';

describe('authorLabel', () => {
  it("SOC-R13: author_deleted면 '탈퇴한 사용자'", () => {
    expect(authorLabel({ nickname: null, author_deleted: true, left_at: null })).toBe('탈퇴한 사용자');
    // 탈퇴 표시가 나간 표시·닉네임보다 먼저다
    expect(authorLabel({ nickname: '하늘', author_deleted: true, left_at: '2026-11-20T00:00:00Z' })).toBe(
      '탈퇴한 사용자',
    );
  });

  it('GRP-R16: 탈퇴하지 않았으면 그룹 화면과 같은 이름 규칙(나감 표시, 알 수 없는 사용자)', () => {
    expect(authorLabel({ nickname: '하늘', author_deleted: false, left_at: null })).toBe('하늘');
    expect(authorLabel({ nickname: '하늘', author_deleted: false, left_at: '2026-11-20T00:00:00Z' })).toBe(
      '하늘 (나감)',
    );
    expect(authorLabel({ nickname: null, author_deleted: false, left_at: null })).toBe('알 수 없는 사용자');
  });
});

import { isCurrentMember } from './membership';
import { canDeleteComment, canSendComment, commentAuthorName, pickCommentId } from './view';

describe('commentAuthorName', () => {
  it('SOC-R2: 닉네임이 있으면 그대로 쓴다', () => {
    expect(commentAuthorName({ userId: 'u1', authorDeleted: false, nickname: '하늘' })).toBe('하늘');
  });
  it('SOC-R2: 프로필을 못 읽으면 "알 수 없는 사용자"', () => {
    expect(commentAuthorName({ userId: 'u1', authorDeleted: false, nickname: null })).toBe('알 수 없는 사용자');
    expect(commentAuthorName({ userId: null, authorDeleted: false, nickname: null })).toBe('알 수 없는 사용자');
  });
  it('SOC-R13: 계정을 지운 작성자는 "탈퇴한 사용자"', () => {
    expect(commentAuthorName({ userId: null, authorDeleted: true, nickname: null })).toBe('탈퇴한 사용자');
  });
});

describe('canDeleteComment', () => {
  it('SOC-R2: 내 댓글에만 삭제 메뉴', () => {
    expect(canDeleteComment({ userId: 'me' }, 'me')).toBe(true);
    expect(canDeleteComment({ userId: 'other' }, 'me')).toBe(false);
  });
  it('SOC-R2: 작성자가 없거나 내가 누군지 모르면 삭제 불가', () => {
    expect(canDeleteComment({ userId: null }, 'me')).toBe(false);
    expect(canDeleteComment({ userId: 'me' }, null)).toBe(false);
  });
});

describe('canSendComment', () => {
  it('SOC-R2: 규칙을 통과하고 보내는 중이 아닐 때만 켠다', () => {
    expect(canSendComment(true, false)).toBe(true);
    expect(canSendComment(false, false)).toBe(false);
    expect(canSendComment(true, true)).toBe(false);
  });
});

describe('isCurrentMember', () => {
  it('SOC-R4: left_at이 없는 행만 현재 멤버', () => {
    expect(isCurrentMember({ left_at: null })).toBe(true);
    expect(isCurrentMember({ left_at: '2026-11-20T00:00:00Z' })).toBe(false);
  });
  it('SOC-R4: 행을 읽지 못하면(RLS) 멤버가 아니다', () => {
    expect(isCurrentMember(null)).toBe(false);
  });
});

describe('pickCommentId', () => {
  it('SOC-R2: 같은 본문 재시도는 처음 만든 id를 다시 쓴다', () => {
    expect(pickCommentId({ id: 'a', body: '안녕' }, '안녕', () => 'new')).toEqual({ id: 'a', body: '안녕' });
  });
  it('SOC-R2: 본문이 바뀌었거나 보낸 적이 없으면 새 id를 만든다', () => {
    expect(pickCommentId({ id: 'a', body: '안녕' }, '안녕하세요', () => 'new')).toEqual({
      id: 'new',
      body: '안녕하세요',
    });
    expect(pickCommentId(null, '안녕', () => 'new')).toEqual({ id: 'new', body: '안녕' });
  });
  it('SOC-R2: 앞뒤 공백만 다른 본문은 같은 본문으로 본다', () => {
    expect(pickCommentId({ id: 'a', body: '안녕' }, ' 안녕 ', () => 'new').id).toBe('a');
  });
});

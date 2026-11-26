import { socialStrings } from './strings';

// 댓글 작성자 이름. 프로필을 못 읽으면 "알 수 없는 사용자", 계정을 지운 작성자는 "탈퇴한 사용자"(SOC-R13).
export function commentAuthorName(c: {
  userId: string | null;
  authorDeleted: boolean;
  nickname: string | null;
}): string {
  if (c.authorDeleted) return socialStrings.withdrawnAuthor;
  return c.nickname ?? socialStrings.unknownAuthor;
}

// 삭제 메뉴는 내 댓글에만 보인다(SOC-R2).
export function canDeleteComment(c: { userId: string | null }, me: string | null): boolean {
  return me !== null && c.userId !== null && c.userId === me;
}

// 보내기 버튼은 댓글 규칙(commentSchema)을 통과하고 보내는 중이 아닐 때만 켠다.
export function canSendComment(valid: boolean, sending: boolean): boolean {
  return valid && !sending;
}

import { memberDisplayName } from '@/src/lib/member-label';

import { socialStrings } from './strings';

// 메시지·댓글 작성자 이름(SOC-R13). 계정을 지운 작성자(author_deleted)는 "탈퇴한 사용자"가 먼저고,
// 그 밖에는 그룹 화면과 같은 이름 규칙(나간 멤버 "(나감)", 프로필을 못 읽으면 "알 수 없는 사용자", GRP-R16)을 쓴다.
export function authorLabel(a: { nickname: string | null; author_deleted: boolean; left_at: string | null }): string {
  if (a.author_deleted) return socialStrings.withdrawnAuthor;
  return memberDisplayName({ nickname: a.nickname, left_at: a.left_at });
}

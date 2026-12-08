import { groupStrings } from './strings';

// 나가기 확인 창 본문. 마지막 멤버가 나가면 방·대화·기록이 모두 지워지므로(GRP-R10, GRP-R23) 그렇게 알린다.
// 그룹과 1대1 방이 같은 규칙을 쓴다. 상대가 이미 나갔거나 탈퇴한 1대1 방도 내가 마지막 멤버다.
type MemberLike = { user_id: string; left_at: string | null };

/** 지금 멤버(나가지 않은 사람)가 나 하나뿐인가. 내 id를 모르면 false */
export function isLastMember(members: readonly MemberLike[], myId: string | null): boolean {
  if (myId === null) return false;
  const current = members.filter((m) => m.left_at === null);
  return current.length === 1 && current[0]?.user_id === myId;
}

export function leaveConfirmBody(members: readonly MemberLike[], myId: string | null): string {
  const s = groupStrings.info;
  return isLastMember(members, myId) ? s.leaveConfirmBodyLast : s.leaveConfirmBody;
}

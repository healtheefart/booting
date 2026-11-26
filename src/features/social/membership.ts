// 나간 그룹(결정 2026-11-25): 현재 멤버가 아니면 리액션·댓글 칸을 그리지 않는다(SOC-R4).
// 행을 읽지 못했거나(RLS) 나간 행이면 멤버가 아니다.
export function isCurrentMember(row: { left_at: string | null } | null): boolean {
  return row !== null && row.left_at === null;
}

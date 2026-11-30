// 여러 기능(그룹·챌린지 상세 등)이 같이 쓰는 이름 규칙이라 src/lib에 둔다. groups는 index.ts에서 다시 내보낸다.
// 나간 멤버 표시(GRP-R16): 메시지·기록 작성자가 그룹을 나갔으면 이름 옆에 "(나감)"을 붙인다.
// 닉네임을 알 수 없는 경우(프로필을 볼 수 없음)는 대체 이름을 쓴다.
export function memberDisplayName(m: { nickname: string | null; left_at: string | null }): string {
  const name = m.nickname ?? '알 수 없는 사용자';
  return m.left_at === null ? name : `${name} (나감)`;
}

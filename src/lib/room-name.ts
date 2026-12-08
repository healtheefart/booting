// 방 이름 칸(group_name)을 채운다(GRP-R24). 1대1 방은 서버 그룹 이름이 null이라,
// 화면이 내 방 목록에서 만든 방 id → 이름 표(direct 기능의 roomTitles)를 넘긴다. 여러 기능(챌린지 탭·내 기록)이 같이 쓴다.
export function roomNameOf(
  groupId: string,
  groupName: string | null,
  titles?: Readonly<Record<string, string>>,
): string {
  return groupName ?? titles?.[groupId] ?? '';
}

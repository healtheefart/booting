// 초대 링크(GRP-R5). 앱 안에서는 `booting://invite/{code}`로 처리한다. 웹 링크 도메인은 미정(02-groups 미정).
export const inviteLink = (code: string): string => `booting://invite/${code}`;

export function inviteShareMessage(groupName: string, code: string): string {
  return `'${groupName}' 그룹에 초대해요. 부팅 앱에서 이 링크를 열어 주세요.\n${inviteLink(code)}`;
}

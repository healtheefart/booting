import { buildInviteUrl } from '@/src/lib/deeplink';

// 초대 링크(GRP-R5, R19). 도메인(EXPO_PUBLIC_WEB_ORIGIN)이 정해져 있으면 https://<도메인>/invite/{code},
// 아직 없으면 앱 안 링크 booting://invite/{code}를 쓴다.
export function inviteLink(code: string): string {
  try {
    return buildInviteUrl(code);
  } catch {
    return `booting://invite/${code}`;
  }
}

export function inviteShareMessage(groupName: string, code: string): string {
  return `'${groupName}' 그룹에 초대해요. 부팅 앱에서 이 링크를 열어 주세요.\n${inviteLink(code)}`;
}

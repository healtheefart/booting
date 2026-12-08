import type { PushData } from './payload';

/**
 * 앱이 켜져 있을 때 받은 푸시를 알림으로 보여 줄지(CHAT-R8).
 * 같은 그룹 채팅을 보고 있으면 채팅·활동 소식은 화면에 바로 보이므로 띄우지 않는다. 그 밖은 띄운다.
 * 쪽지·쪽지 답장(NOTE-R4, R8)은 그 방을 보고 있어도 띄운다(답장 화면으로 가는 입구이고, 숨김 규칙은 chat·activity만이다).
 * `d`가 null(해석하지 못한 data, 예: 이 앱이 모르는 종류)이면 띄운다.
 */
export function shouldPresent(d: PushData | null, viewingChatGroupId: string | null): boolean {
  if (!d || viewingChatGroupId === null) return true;
  if (d.kind === 'chat' || d.kind === 'activity') return d.groupId !== viewingChatGroupId;
  return true;
}

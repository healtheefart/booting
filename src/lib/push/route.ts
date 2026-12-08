import type { PushData } from './payload';

// 푸시를 눌렀을 때 갈 화면(CHAT-R8, R14, REC-R17, NOTE-R4, R8, ADR-0024).

/**
 * 알림 본문을 그냥 눌렀을 때 expo-notifications가 주는 액션 식별자
 * (`Notifications.DEFAULT_ACTION_IDENTIFIER`와 같은 값). src/lib는 features를 import할 수 없어서 따로 둔다.
 */
export const PUSH_DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';

/** 알림 본문을 눌렀을 때의 경로 */
export function routeForPush(d: PushData): string {
  switch (d.kind) {
    case 'chat':
      return `/group/${d.groupId}?tab=chat`;
    case 'activity':
      // 화면 쪽에서 챌린지 탭을 아래에 깔고 연다(ADR-0024)
      return `/challenge/${d.challengeId}/reel/${d.userId}/${d.dayKey}`;
    case 'media_expiring':
      // 그 날짜를 여는 것은 M4
      return `/my-records?day=${d.dayKey}`;
    case 'note':
      // 답장 촬영 화면(M8-T9). 답할 수 없는 쪽지(NOTE-R7)면 그 화면이 방으로 보낸다.
      // features/notes의 noteReplyRoute와 같은 모양이다(src/lib는 features를 import할 수 없다)
      return `/(modals)/note-reply/${d.noteId}?roomId=${d.roomId}`;
    case 'note_reply':
      return `/group/${d.roomId}?tab=chat`;
  }
}

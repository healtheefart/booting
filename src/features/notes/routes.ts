// 쪽지 화면 경로. 푸시 이동(src/lib/push/route.ts)도 같은 모양을 쓴다(src/lib는 features를 import할 수 없어 따로 적는다).

/** 쪽지 답장 촬영 화면(NOTE-R5). 화면은 M8-T9가 만든다. 답할 수 없으면 그 화면이 방으로 보낸다 */
export const noteReplyRoute = (noteId: string, roomId: string): string =>
  `/(modals)/note-reply/${noteId}?roomId=${roomId}`;

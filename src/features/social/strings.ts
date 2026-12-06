// 리액션 화면 문구. 리액션 라벨·오류 문구는 reactions.ts·errors.ts에 있다.
// 터치 이름(접근성 레이블)은 *Label.
export const socialStrings = {
  reactionsGroupLabel: '리액션',
  reactionLabel: (label: string, count: number, mine: boolean) => `${label}, ${count}개${mine ? ', 내가 누름' : ''}`,
  close: '닫기',
  withdrawnAuthor: '탈퇴한 사용자',
  // 채팅 메시지 아래 칩과 진입점
  chipLabel: (label: string, count: number, mine: boolean) =>
    mine ? `${label}, ${count}개, 내가 누름. 누르면 취소` : `${label}, ${count}개. 누르면 나도 남김`,
  messageReactionsOpen: '반응',
  messageReactionsOpenLabel: '이 메시지에 반응 남기기',
  actionReact: '반응 남기기',
  reactionSheetTitle: '반응 남기기',
  reactionSheetCloseLabel: '반응 창 닫기',
  // 길게 누르기 메뉴·접근성 동작의 [답장](CHAT-R19). 붙은 것의 문구는 채팅 strings에 있다.
  reply: '답장',
  replyLabel: '이 메시지에 답장하기',
} as const;

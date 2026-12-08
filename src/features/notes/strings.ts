// 쪽지 문구(NOTE-R1~R9, R13, CHAT-R16). 같은 문구는 이 파일 한 곳에만 둔다.
export const noteStrings = {
  /** 채팅 입력창의 [쪽지] 버튼 */
  button: '쪽지',
  buttonLabel: '쪽지 보내기',
  title: '쪽지 보내기',
  placeholder: '짧게 물어보세요(50자까지)',
  tooLong: '쪽지는 50자까지 쓸 수 있어요',
  recipients: '받는 사람',
  all: '전체',
  send: '보내기',
  close: '닫기',
  /** 보내기 제한으로 빠진 사람(NOTE-R9) */
  skippedPending: (name: string) => `${name}님에게는 보내지 못했어요. 아직 답하지 않은 쪽지가 있어요`,
  skippedDailyLimit: (name: string) => `${name}님에게는 오늘 보낼 수 있는 쪽지를 다 보냈어요`,
  sendFailed: '쪽지를 보내지 못했어요. 다시 시도해 주세요',
  /** 받는 사람별 상태(CHAT-R16, NOTE-R7) */
  state: { waiting: '답장 기다림', replied: '답함', expired: '답장 시간이 지났어요' },
  reply: '답장하기',
  noteHeader: (name: string) => `${name}님의 쪽지`,
  replyHeader: (name: string) => `${name}님의 답장`,
  playReply: '답장 영상 재생',
} as const;

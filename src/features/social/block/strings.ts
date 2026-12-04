// 차단 문구(SOC-R6, R12). 같은 문구는 이 파일 한 곳에만 둔다. 터치 이름(접근성 레이블)은 *Label.
// blockedMessage는 스펙 고정 문구다(SOC-R12). 나머지는 M6 리디자인에서 다시 다듬는다.
export const blockStrings = {
  /** 채팅에서 접힌 행(SOC-R12, 스펙 고정). 눌러도 펼치지 않는다 */
  blockedMessage: '차단한 사용자의 메시지',
  block: '차단',
  blockLabel: (name: string) => `${name}님 차단`,
  confirmTitle: (name: string) => `${name}님을 차단할까요?`,
  confirmBody: '이 사람의 기록, 하루 영상, 댓글이 보이지 않고 메시지는 접혀요. 상대에게는 알리지 않아요.',
  confirm: '차단하기',
  cancel: '취소',
  close: '닫기',
  closeLabel: '메뉴 닫기',
  blockFailed: '차단하지 못했어요. 잠시 뒤에 다시 해 주세요.',
  // 설정 → 차단 목록
  listTitle: '차단 목록',
  listOpenLabel: '차단 목록 보기',
  listCloseLabel: '차단 목록 닫기',
  listEmpty: '차단한 사용자가 없어요.',
  listLoading: '차단 목록을 불러오고 있어요…',
  listLoadFailed: '차단 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '차단 목록 다시 불러오기',
  unblock: '차단 풀기',
  unblockLabel: (name: string) => `${name}님 차단 풀기`,
  unblockFailed: '차단을 풀지 못했어요. 잠시 뒤에 다시 해 주세요.',
  unknownUser: '알 수 없는 사용자',
} as const;

// 하루 영상 화면 문구(REEL-R3, R9~R11). 터치 이름(접근성 레이블)은 *Label.
export const reelStrings = {
  loading: '불러오고 있어요…',
  loadFailed: '불러오지 못했어요. 인터넷을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '다시 시도하기',
  back: '뒤로',
  backLabel: '뒤로 가기',
  empty: '이 날의 영상이 없어요',
  badDay: '날짜를 알 수 없어요',
  replay: '다시 보기',
  replayLabel: '하루 영상 처음부터 다시 보기',
  playerLabel: (n: number, total: number) => `하루 영상 ${total}개 중 ${n}번째`,
  noticeLabel: (message: string) => message,
} as const;

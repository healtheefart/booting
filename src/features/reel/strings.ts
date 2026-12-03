// 하루 영상 화면 문구(REEL-R3, R9~R11). 터치 이름(접근성 레이블)은 *Label.
export const reelStrings = {
  loading: '불러오고 있어요…',
  loadFailed: '불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
  retry: '다시 시도',
  retryLabel: '다시 시도하기',
  back: '뒤로',
  backLabel: '뒤로 가기',
  empty: '이 날의 영상이 없어요',
  badDay: '날짜를 알 수 없어요',
  replay: '다시 보기',
  replayLabel: '하루 영상 처음부터 다시 보기',
  save: '저장',
  saveLabel: '하루 영상을 사진 앱에 저장하기',
  share: '공유',
  shareLabel: '하루 영상 공유하기',
  fallbackTitle: '하루 영상',
  alreadyMerging: '이미 합치는 중이에요',
  playerLabel: (n: number, total: number) => `하루 영상 ${total}개 중 ${n}번째`,
  noticeLabel: (message: string) => message,
  /** 재생 중 겹침의 접근성 레이블. 메모가 있으면 순서 다음에 읽는다(REEL-R4). */
  overlayLabel: (position: string, overlay: string, memo: string | null) =>
    memo ? `${position}. ${memo}. ${overlay}` : `${position}. ${overlay}`,
} as const;

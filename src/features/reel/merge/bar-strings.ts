// 전역 합치기 바 문구(MY-R6, REEL-R6~R12). 터치 이름(접근성 레이블)은 *Label.
// 오류 문구는 messages.ts(mergeErrorMessage), 빠진 개수 안내(skippedNotice)도 messages.ts에 있다.
// 아래는 작업자가 정한 임시 문구라서 사람이 확인한다.
export const barStrings = {
  downloading: '영상을 받고 있어요',
  merging: '영상을 합치고 있어요',
  ready: '영상이 준비됐어요. 저장하거나 공유해 주세요',
  saving: '마무리하고 있어요',
  done: '영상 합치기를 마쳤어요',
  cancel: '취소',
  cancelLabel: '합치기 취소하기',
  save: '저장',
  saveLabel: '합친 영상을 사진 앱에 저장하기',
  share: '공유',
  shareLabel: '합친 영상 공유하기',
  retry: '다시 시도',
  retryLabel: '합치기 다시 시도하기',
  openSettings: '설정 열기',
  openSettingsLabel: '사진 저장 권한을 켜러 설정 열기',
  close: '닫기',
  closeLabel: '안내 닫기',
  percentLabel: (p: number) => `${p}%`,
  progressLabel: (text: string, p: number) => `${text} ${p}%`,
} as const;

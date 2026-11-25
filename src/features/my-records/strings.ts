// 내 기록 문구(MY-R4, R5, R7).
export const strings = {
  uploading: '올리는 중',
  mergeDay: '이날 영상 합치기',
  viewReel: '하루 영상 보기',
  alreadyMerging: '이미 합치는 중이에요',
} as const;

/** 보관 기간이 지나 빼고 합친 클립 수 안내(MY-R5) */
export function skippedNotice(n: number): string {
  return `보관 기간이 지난 영상 ${n}개는 빼고 합쳤어요`;
}

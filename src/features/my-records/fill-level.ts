// 캘린더 날짜 칸 채움 단계(디자인 중심 1: 쌓인 기록을 한눈에). 화면은 이 값을 그리기만 한다.

export type FillLevel = 0 | 1 | 2 | 3;

/**
 * 그날 클립 수를 그 달 최댓값에 견준 채움 단계. 0개면 0, 그 밖에는 ceil(3 × 개수 / 최댓값)을 1~3으로 자른다.
 * 최댓값이 0 이하이면 개수가 있을 때 1.
 */
export function dayFillLevel(clipCount: number, maxInMonth: number): FillLevel {
  if (clipCount <= 0) return 0;
  if (maxInMonth <= 0) return 1;
  const level = Math.ceil((3 * clipCount) / maxInMonth);
  return Math.min(3, Math.max(1, level)) as FillLevel;
}

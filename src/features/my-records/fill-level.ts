// 캘린더 날짜 칸 채움 단계(디자인 중심 1: 쌓인 기록을 한눈에). 화면은 이 값을 그리기만 한다.
import type { MonthCells } from './pending';
import type { MyMonthRow } from './types';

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

/**
 * 그 달 날짜별 채움 단계. 칸 클립 수는 그날 서버 기록 수(`record_count`) 합이고,
 * 서버 합이 0인데 올리는 중 항목만 있으면 올리는 중 챌린지 수로 센다(MY-R7). 최댓값은 그 달 칸들의 클립 수 최댓값이다.
 */
export function monthFillLevels(rows: MyMonthRow[], cells: MonthCells): Record<string, FillLevel> {
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.day_key] = (counts[r.day_key] ?? 0) + Math.max(0, r.record_count);
  for (const [dayKey, cell] of Object.entries(cells)) {
    if ((counts[dayKey] ?? 0) > 0) continue;
    counts[dayKey] = cell.items.filter((it) => it.pending).length;
  }
  const max = Math.max(0, ...Object.values(counts));
  const levels: Record<string, FillLevel> = {};
  for (const [dayKey, n] of Object.entries(counts)) levels[dayKey] = dayFillLevel(n, max);
  return levels;
}

/** 채움 단계 모양: 칸 바탕 색 역할과 아래에서부터 `fill`로 채울 비율. `fill` 위에는 글자를 두지 않는다. */
export function fillShape(level: FillLevel): { base: 'track' | 'accentSoft' | 'fill'; ratio: number } {
  if (level === 0) return { base: 'track', ratio: 0 };
  if (level === 1) return { base: 'accentSoft', ratio: 0 };
  if (level === 2) return { base: 'accentSoft', ratio: 0.5 };
  return { base: 'fill', ratio: 1 };
}

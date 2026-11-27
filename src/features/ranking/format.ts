import { formatNumber } from '@/src/features/challenges';

import { rankingStrings } from './strings';
import type { RankingRow, RankingType, StatsInput } from './types';

const won = (n: number): string => `₩${formatNumber(n)}`;
const percent = (ratio: number): number => Math.floor(ratio * 100 + 1e-9);

/** 순위 한 줄의 지표 문구. 예: "달성 40% · 연속 3일", "32.5 km", "남은 예산 62%", "예산 초과 ₩3,000" */
export function metricLabel(type: RankingType, row: RankingRow, unit: string | null = null): string {
  switch (type) {
    case 'proof':
      return `달성 ${percent(row.rate ?? 0)}% · ${rankingStrings.statsStreak(row.streak)}`;
    case 'accumulate': {
      const total = row.total ?? 0;
      if (unit === '원') return won(total);
      return unit ? `${formatNumber(total)} ${unit}` : formatNumber(total);
    }
    case 'budget': {
      if (row.overBudget) return `${rankingStrings.overBudgetBadge} ${won(-(row.remaining ?? 0))}`;
      return `남은 예산 ${percent(row.remainingRatio ?? 0)}%`;
    }
  }
}

/** 예산 안(위)과 예산 초과(구분선 아래)로 나눈다. 순서는 그대로 둔다. */
export function splitOverBudget<T extends { overBudget: boolean }>(rows: readonly T[]): { within: T[]; over: T[] } {
  return { within: rows.filter((r) => !r.overBudget), over: rows.filter((r) => r.overBudget) };
}

/** 개인 통계 카드 줄(RANK-R1). 인증형은 달성률·연속, 누적형은 누적값·비율, 예산형은 사용액·남은 예산. */
export function statsLines(type: RankingType, s: StatsInput): string[] {
  const t = rankingStrings;
  switch (type) {
    case 'proof':
      return [s.progress, t.statsStreak(s.streak), t.statsDays(s.days)];
    case 'accumulate':
      return [s.progress, t.statsDays(s.days)];
    case 'budget':
      return [t.statsSpent(won(s.spent ?? 0)), s.progress];
  }
}

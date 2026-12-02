import { fillRatio } from '@/src/lib/fill-ratio';

import type { ChallengeType, ProgressRow } from './types';

// 진행률 문구(CHL-R7~R9, CTAB-R3). 예: "달성 40%", "남은 예산 ₩12,000", "초과 ₩3,000", "32.5 / 100 km".

/** 천 단위 쉼표, 소수는 둘째 자리까지(반올림). 기기 Intl 지원과 상관없이 같은 결과를 낸다. */
export function formatNumber(n: number): string {
  const rounded = Math.round(Math.abs(n) * 100) / 100;
  const [int = '0', frac] = String(rounded).split('.');
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = n < 0 && rounded !== 0 ? '-' : '';
  return `${sign}${withCommas}${frac ? `.${frac}` : ''}`;
}

const won = (n: number): string => `₩${formatNumber(n)}`;

export function formatProgress(type: ChallengeType, row: ProgressRow): string {
  switch (type) {
    case 'proof':
      return `달성 ${Math.floor((row.rate ?? 0) * 100 + 1e-9)}%`;
    case 'budget': {
      const remaining = row.remaining ?? 0;
      return remaining < 0 ? `초과 ${won(-remaining)}` : `남은 예산 ${won(remaining)}`;
    }
    case 'accumulate': {
      const total = row.total ?? 0;
      const goal = row.goal_value ?? 0;
      if (row.unit === '원') return `${won(total)} / ${won(goal)}`;
      const unit = row.unit ? ` ${row.unit}` : '';
      return `${formatNumber(total)} / ${formatNumber(goal)}${unit}`;
    }
  }
}

export type FillRow = ProgressRow & {
  spent?: number | null;
  budget_amount?: number | null;
};

/** 쌓인 양 막대의 채움(0~1). 인증형 달성률, 예산형 쓴 양 / 예산, 누적형 합계 / 목표 */
export function progressFill(type: ChallengeType, row: FillRow): number {
  switch (type) {
    case 'proof':
      return fillRatio(row.rate ?? 0, 1);
    case 'budget':
      return fillRatio(row.spent ?? 0, row.budget_amount ?? 0);
    case 'accumulate':
      return fillRatio(row.total ?? 0, row.goal_value ?? 0);
  }
}

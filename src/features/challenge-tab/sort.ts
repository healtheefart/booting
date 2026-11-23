import type { CardFilter, ChallengeCardRow } from './types';

// 챌린지 탭 정렬(CTAB-R6)과 형식 필터(CTAB-R10).
// 묶음 1: 오늘 아직 기록하지 않은 인증형·누적형
// 묶음 2: 오늘 기록한 인증형·누적형, 그리고 예산형(예산형은 기록 여부로 올리지 않는다)
// 묶음 3: 시작 전 챌린지
// 같은 묶음 안에서는 종료일이 가까운 순서.

function bucket(row: ChallengeCardRow, today: string): 1 | 2 | 3 {
  if (row.start_date > today) return 3;
  if (row.type === 'budget') return 2;
  return row.today_count > 0 ? 2 : 1;
}

export function sortCards(rows: ChallengeCardRow[], today: string): ChallengeCardRow[] {
  return rows
    .map((row, i) => ({ row, i, b: bucket(row, today) }))
    .sort((x, y) => x.b - y.b || x.row.end_date.localeCompare(y.row.end_date) || x.i - y.i)
    .map((x) => x.row);
}

export function filterCards(rows: ChallengeCardRow[], type: CardFilter): ChallengeCardRow[] {
  return type === 'all' ? rows : rows.filter((r) => r.type === type);
}

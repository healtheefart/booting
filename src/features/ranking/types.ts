export type RankingType = 'proof' | 'budget' | 'accumulate';

/** `challenge_ranking` 한 줄(숫자는 number로 바꾼 값) */
export type RankingRow = {
  userId: string;
  rank: number;
  days: number;
  streak: number;
  rate: number | null;
  total: number | null;
  spent: number | null;
  remaining: number | null;
  remainingRatio: number | null;
  overBudget: boolean;
};

/** 화면에 그리는 순위 줄: 순위 행 + 프로필 */
export type RankingEntry = RankingRow & { nickname: string; avatarPath: string | null };

/** 개인 통계 카드 입력(챌린지 상세의 내 참여자 줄에서 온다) */
export type StatsInput = { progress: string; streak: number; days: number; spent: number | null };

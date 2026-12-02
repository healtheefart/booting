import { displayTitle, formatProgress, type QueuedRecord } from '@/src/features/challenges';
import { dayKeyOf } from '@/src/lib/day-key';
import { fillRatio } from '@/src/lib/fill-ratio';

import { recordButtonState, startLabel, todayLabel } from './card-state';
import type { ChallengeCardRow } from './types';

// 카드 한 장에 보여 줄 값을 한곳에서 만든다(CTAB-R3, R4, R8). 화면은 이 값을 그리기만 한다.

export type CardView = {
  title: string;
  icon: string | null;
  groupName: string;
  progress: string;
  /** 쌓인 양 막대의 채움(0~1). 인증형 달성률, 예산형 쓴 양 / 예산, 누적형 합계 / 목표 */
  fill: number;
  today: string;
  start: string | null;
  button: { enabled: boolean; reason: string | null };
  /** 대기열 기록이 있으면 그 상태 문구("올리는 중", 못 올렸으면 "올리지 못했어요", CTAB-R8, REC-R14), 없으면 null */
  uploadLabel: string | null;
};

/** `jobs`는 현재 사용자의 대기열 작업. `uploadLabelOf`는 작업 상태 → 문구(records 기능의 `uploadStatus`). */
export function cardView(
  row: ChallengeCardRow,
  jobs: readonly QueuedRecord[],
  now: Date,
  uploadLabelOf: (state: QueuedRecord['state']) => string,
): CardView {
  // 못 올린(멈춤·거부) 기록이 있으면 그것을 먼저 알린다. 거부된 기록도 숨기지 않아야 상세에서 지울 수 있다(REC-R14).
  // 기록 제한 계산(recordButtonState → withQueuedRecords)에서는 거부된 기록을 뺀다.
  const mine = jobs.filter((j) => j.challengeId === row.challenge_id);
  const first = mine.find((j) => j.state === 'stalled' || j.state === 'rejected') ?? mine[0];
  return {
    title: displayTitle(row, row),
    icon: row.icon,
    groupName: row.group_name,
    progress: formatProgress(row.type, row),
    fill: cardFill(row),
    today: todayLabel(row),
    start: startLabel(row, dayKeyOf(now)),
    button: recordButtonState(row, now, jobs),
    uploadLabel: first ? uploadLabelOf(first.state) : null,
  };
}

function cardFill(row: ChallengeCardRow): number {
  switch (row.type) {
    case 'proof':
      return fillRatio(row.rate ?? 0, 1);
    case 'budget':
      return fillRatio(row.spent ?? 0, row.budget_amount ?? 0);
    case 'accumulate':
      return fillRatio(row.total ?? 0, row.goal_value ?? 0);
  }
}

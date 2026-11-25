import { displayTitle, formatProgress, type QueuedRecord } from '@/src/features/challenges';
import { dayKeyOf } from '@/src/lib/day-key';

import { recordButtonState, startLabel, todayLabel } from './card-state';
import type { ChallengeCardRow } from './types';

// 카드 한 장에 보여 줄 값을 한곳에서 만든다(CTAB-R3, R4, R8). 화면은 이 값을 그리기만 한다.

export type CardView = {
  title: string;
  icon: string | null;
  groupName: string;
  progress: string;
  today: string;
  start: string | null;
  button: { enabled: boolean; reason: string | null };
  /** 대기열에 올리는 중인 기록이 있으면 그 상태 문구(CTAB-R8), 없으면 null */
  uploadLabel: string | null;
};

/** `jobs`는 현재 사용자의 대기열 작업. `uploadLabelOf`는 작업 상태 → 문구(records 기능의 `uploadStatus`). */
export function cardView(
  row: ChallengeCardRow,
  jobs: readonly QueuedRecord[],
  now: Date,
  uploadLabelOf: (state: QueuedRecord['state']) => string,
): CardView {
  const mine = jobs.filter((j) => j.challengeId === row.challenge_id && j.state !== 'rejected');
  const first = mine[0];
  return {
    title: displayTitle(row, row),
    icon: row.icon,
    groupName: row.group_name,
    progress: formatProgress(row.type, { ...row, unit: null }),
    today: todayLabel(row),
    start: startLabel(row, dayKeyOf(now)),
    button: recordButtonState(row, now, jobs),
    uploadLabel: first ? uploadLabelOf(first.state) : null,
  };
}

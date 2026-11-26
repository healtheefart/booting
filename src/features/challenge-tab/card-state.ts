import { formatNumber, nextRecordAt, withQueuedRecords, type QueuedRecord } from '@/src/features/challenges';
import { dayKeyOf, formatWhen } from '@/src/lib/day-key';
import { nextWakeAt } from '@/src/lib/wake';

import { strings } from './strings';
import type { ChallengeCardRow } from './types';

// 카드 상태(CTAB-R3, R4: 시작 전·종료 후·기록 제한이면 비활성). 오늘은 KST 새벽 4시 기준 day_key다.

/** 다음 기록 안내. 시각은 상세·촬영 화면과 같은 표기('오늘 오후 3시', '내일 오전 4시', #59)다. */
function nextRecordReason(next: Date, now: Date): string {
  return strings.nextRecordAt(formatWhen(next, now));
}

/** `queued`는 업로드 대기열 작업(오프라인에서 찍어 아직 올라가지 않은 기록도 제한에 넣는다). */
export function recordButtonState(
  row: ChallengeCardRow,
  now: Date,
  queued: readonly QueuedRecord[] = [],
): { enabled: boolean; reason: string | null } {
  const today = dayKeyOf(now);
  if (today < row.start_date) return { enabled: false, reason: strings.recordableFrom(row.start_date) };
  if (today > row.end_date) return { enabled: false, reason: strings.ended };
  const next = nextRecordAt(row.record_limit, withQueuedRecords(row.today_records, queued, row.challenge_id), now);
  if (next) return { enabled: false, reason: nextRecordReason(next, now) };
  return { enabled: true, reason: null };
}

/**
 * 카드 버튼 상태가 시간만으로 바뀌는 가장 이른 시각(ms, CTAB-R4): 기록 제한이 풀리는 시각과 다음 하루 경계(KST 04:00).
 * 시작일·종료일도 하루 경계에서 바뀌므로 경계만 보면 된다. 화면은 이 시각에 한 번 다시 그린다.
 */
export function cardsWakeAt(rows: readonly ChallengeCardRow[], queued: readonly QueuedRecord[], now: Date): number {
  const today = dayKeyOf(now);
  const unlocks = rows
    .filter((row) => row.start_date <= today && today <= row.end_date)
    .map((row) => nextRecordAt(row.record_limit, withQueuedRecords(row.today_records, queued, row.challenge_id), now));
  return nextWakeAt(now, unlocks);
}

export function todayLabel(row: ChallengeCardRow): string {
  if (row.type === 'budget') return strings.todayAmount(`₩${formatNumber(row.today_amount ?? 0)}`);
  return row.today_count > 0 ? strings.todayCount(row.today_count) : strings.todayNone;
}

/** 시작 전이면 '11/25 시작', 시작했으면 null. `today`는 지금의 day_key. */
export function startLabel(row: ChallengeCardRow, today: string): string | null {
  return row.start_date > today ? strings.startsOn(row.start_date) : null;
}

/**
 * 지금 그 챌린지를 기록할 수 있는가(SOC-R3 찌르기 [기록하기]). 내 카드에 없으면(참여하지 않음·끝남) false.
 * 판정은 카드 [기록하기] 버튼과 같다(recordButtonState).
 */
export function canRecordChallenge(
  rows: readonly ChallengeCardRow[],
  challengeId: string,
  now: Date,
  queued: readonly QueuedRecord[] = [],
): boolean {
  const row = rows.find((r) => r.challenge_id === challengeId);
  return row ? recordButtonState(row, now, queued).enabled : false;
}

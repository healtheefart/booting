import { formatNumber, nextRecordAt, withQueuedRecords, type QueuedRecord } from '@/src/features/challenges';
import { dayKeyOf } from '@/src/lib/day-key';
import { nextWakeAt } from '@/src/lib/wake';

import { strings } from './strings';
import type { ChallengeCardRow } from './types';

// 카드 상태(CTAB-R3, R4: 시작 전·종료 후·기록 제한이면 비활성). 오늘은 KST 새벽 4시 기준 day_key다.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const kstIso = (d: Date): string => new Date(d.getTime() + KST_OFFSET_MS).toISOString();
const kstHourMinute = (d: Date): string => kstIso(d).slice(11, 16);

/** KST 12시간제 'AM 04:00', 'PM 01:30', 자정은 'AM 12:00' */
function kstAmPm(d: Date): string {
  const [h = 0, m = 0] = kstHourMinute(d).split(':').map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h < 12 ? 'AM' : 'PM'} ${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 다음 기록 안내. 지금과 KST 달력 날짜가 다르면 '내일 AM 04:00', 같으면 '15:00'. */
function nextRecordReason(next: Date, now: Date): string {
  return kstIso(next).slice(0, 10) > kstIso(now).slice(0, 10)
    ? strings.nextRecordTomorrow(kstAmPm(next))
    : strings.nextRecordAt(kstHourMinute(next));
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

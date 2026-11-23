import { addDays, dayKeyOf, dayKeyStart } from '@/src/lib/day-key';

import type { UploadJob } from '@/src/lib/upload-queue';

import type { MyRecordTime, RecordLimit } from './types';

// 다음에 기록할 수 있는 시각(REC-R7, CHL-R5). 화면 안내용이고 최종 판정은 DB 트리거가 한다.
// null이면 지금 기록할 수 있다. 판정은 촬영 시각(captured_at)과 day_key 기준이다(REC-R13).
export const DAILY_RECORD_CAP = 30;
const HOUR_MS = 60 * 60 * 1000;

export function nextRecordAt(limit: RecordLimit, mine: MyRecordTime[], now: Date): Date | null {
  const today = dayKeyOf(now);
  const todayCount = mine.filter((r) => r.day_key === today).length;
  const tomorrowStart = dayKeyStart(addDays(today, 1)).getTime();
  const blockedUntil: number[] = [];

  if (todayCount >= DAILY_RECORD_CAP) blockedUntil.push(tomorrowStart);
  if (limit.mode === 'per_day' && todayCount >= limit.value) blockedUntil.push(tomorrowStart);
  if (limit.mode === 'interval' && mine.length > 0) {
    const last = Math.max(...mine.map((r) => Date.parse(r.captured_at)));
    blockedUntil.push(last + limit.value * HOUR_MS);
  }

  const until = Math.max(...blockedUntil, -Infinity);
  return until > now.getTime() ? new Date(until) : null;
}

export type QueuedRecord = Pick<UploadJob, 'id' | 'challengeId' | 'capturedAt' | 'state'>;

/**
 * 서버 기록에 아직 올라가지 않은 대기열 기록을 더한다(REC-R7 안내용, ADR-0009).
 * 서버가 거부한(rejected) 기록은 빼고, 서버에 이미 있는 id는 한 번만 센다.
 */
export function withQueuedRecords(
  server: readonly MyRecordTime[],
  queued: readonly QueuedRecord[],
  challengeId: string,
): MyRecordTime[] {
  const seen = new Set(server.map((r) => r.id).filter((id): id is string => id !== undefined));
  const pending = queued
    .filter((j) => j.challengeId === challengeId && j.state !== 'rejected' && !seen.has(j.id))
    .map((j) => ({ id: j.id, captured_at: j.capturedAt, day_key: dayKeyOf(new Date(j.capturedAt)) }));
  return [...server, ...pending];
}

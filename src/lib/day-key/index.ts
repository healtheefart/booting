// 하루(day_key) 규칙: KST 새벽 4시부터 다음 날 새벽 4시까지(ADR-0004).
// DB 함수 public.day_key_of(ts)와 같은 규칙이고, 같은 케이스 파일
// supabase/tests/fixtures/day-key-cases.json으로 테스트한다.
// 한국은 일광절약시간이 없어서 UTC+9 고정 오프셋으로 계산한다.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_START_HOUR = 4;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function toDayKey(utcMidnightMs: number): string {
  return new Date(utcMidnightMs).toISOString().slice(0, 10);
}

/** 촬영 시각의 day_key(YYYY-MM-DD). 화면 표시용이고 최종 값은 DB가 계산한다. */
export function dayKeyOf(at: Date): string {
  return toDayKey(at.getTime() + KST_OFFSET_MS - DAY_START_HOUR * HOUR_MS);
}

export function currentDayKey(now: Date = new Date()): string {
  return dayKeyOf(now);
}

function parseDayKey(dayKey: string): number {
  const ms = Date.parse(`${dayKey}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new Error(`잘못된 day_key: ${dayKey}`);
  return ms;
}

export function addDays(dayKey: string, n: number): string {
  return toDayKey(parseDayKey(dayKey) + n * DAY_MS);
}

/** 그날이 시작되는 순간(KST 04:00)의 Date */
export function dayKeyStart(dayKey: string): Date {
  return new Date(parseDayKey(dayKey) + DAY_START_HOUR * HOUR_MS - KST_OFFSET_MS);
}

export { formatWhen } from './format-when';

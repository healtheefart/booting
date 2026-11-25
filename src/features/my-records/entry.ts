// 내 기록 탭 진입(MY-R8)과 날짜 누르기(MY-R4).
import { z } from 'zod';

import { currentDayKey } from '@/src/lib/day-key';

import { monthOf } from './calendar';

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD'가 실제로 있는 날짜인지(Date.UTC로 만든 뒤 연·월·일이 그대로인지) */
function isRealDate(dayKey: string): boolean {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const expiringPushSchema = z.object({
  kind: z.literal('media_expiring'),
  dayKey: z.string().regex(DAY_KEY_RE).refine(isRealDate),
});

/** 만료 예고 푸시(REC-R17) data에서 dayKey를 꺼낸다. 형식이 틀리면 null. */
export function parseExpiringPush(data: unknown): string | null {
  const parsed = expiringPushSchema.safeParse(data);
  return parsed.success ? parsed.data.dayKey : null;
}

export type MyRecordsInitialView = { view: 'calendar'; month: string; selectedDay: string | null };

/** 탭을 열면 항상 이번 달(day_key 기준) 캘린더. 푸시로 들어오면 그 날짜의 달을 열고 그 날짜를 고른다. */
export function initialView(now: Date, pushDayKey?: string | null): MyRecordsInitialView {
  if (pushDayKey && DAY_KEY_RE.test(pushDayKey)) {
    return { view: 'calendar', month: monthOf(pushDayKey), selectedDay: pushDayKey };
  }
  return { view: 'calendar', month: monthOf(currentDayKey(now)), selectedDay: null };
}

/** 기록이 없는 날은 아무 화면도 열지 않는다. */
export function onDayPress(
  dayKey: string,
  hasRecords: boolean,
): { navigate: false } | { navigate: true; href: string } {
  return hasRecords ? { navigate: true, href: `/my-records/${dayKey}` } : { navigate: false };
}

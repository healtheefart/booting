import { z } from 'zod';

import { alarmStrings as s } from './strings';

// 챌린지 알림 설정(CHL-R19). 앱 검증은 편의용이고 최종 판정은 DB(set_challenge_alarms, check·트리거)가 한다.
// 요일 번호는 1(월)~7(일)(ISO), 시각은 KST 벽시계 'HH:MM'(24:00 미만, 분 단위).

export const MAX_ALARMS = 3;
export const REPEAT_INTERVALS = [10, 20, 30, 60] as const;
export const REPEAT_COUNTS = [1, 2, 3] as const;

export type RepeatInterval = (typeof REPEAT_INTERVALS)[number];
export type RepeatCount = (typeof REPEAT_COUNTS)[number];
export type AlarmRepeat = null | { intervalMin: RepeatInterval; count: RepeatCount };

const weekdaysSchema = z
  .array(z.number().int().min(1).max(7))
  .min(1, s.errors.weekdays)
  .max(7)
  .refine((d) => new Set(d).size === d.length, s.errors.weekdays);

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, s.errors.time);

const repeatSchema = z
  .object({
    intervalMin: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(60)], s.errors.repeat),
    count: z.union([z.literal(1), z.literal(2), z.literal(3)], s.errors.repeat),
  })
  .nullable();

/** 두 알림이 같은 요일·같은 시각을 함께 갖는가 */
const overlaps = (a: { weekdays: number[]; time: string }, b: { weekdays: number[]; time: string }) =>
  a.time === b.time && a.weekdays.some((d) => b.weekdays.includes(d));

export const alarmSchema = z
  .object({
    alarms: z.array(z.object({ weekdays: weekdaysSchema, time: timeSchema })).max(MAX_ALARMS, s.errors.tooMany),
    repeat: repeatSchema,
  })
  .superRefine((v, ctx) => {
    for (let i = 0; i < v.alarms.length; i++) {
      for (let j = i + 1; j < v.alarms.length; j++) {
        if (overlaps(v.alarms[i]!, v.alarms[j]!)) {
          ctx.addIssue({ code: 'custom', message: s.errors.overlap, path: ['alarms', j] });
          return;
        }
      }
    }
  });

export type AlarmSettings = {
  alarms: { weekdays: number[]; time: string }[];
  repeat: AlarmRepeat;
};

/** 편집 중인 값. 시·분은 입력 글자 그대로 둔다 */
export type AlarmDraftItem = { weekdays: number[]; hour: string; minute: string };
export type AlarmDraft = { alarms: AlarmDraftItem[]; repeat: AlarmRepeat };

export const emptyAlarmDraft: AlarmDraft = { alarms: [], repeat: null };

export const newAlarmDraft = (): AlarmDraftItem => ({ weekdays: [], hour: '', minute: '' });

/** 1~2자리 숫자이고 [0, max] 안이면 두 자리 문자열, 아니면 null */
function twoDigits(raw: string, max: number): string | null {
  const t = raw.trim();
  if (!/^\d{1,2}$/.test(t)) return null;
  const n = Number(t);
  return n <= max ? String(n).padStart(2, '0') : null;
}

export type AlarmParse = { ok: true; value: AlarmSettings } | { ok: false; message: string };

/** 편집 값을 저장할 설정으로 바꾼다. 알림이 없으면 다시 알림도 끈다(보낼 알림이 없다). */
export function toAlarmSettings(draft: AlarmDraft): AlarmParse {
  const alarms: AlarmSettings['alarms'] = [];
  for (const a of draft.alarms) {
    if (a.weekdays.length === 0) return { ok: false, message: s.errors.weekdays };
    const hh = twoDigits(a.hour, 23);
    const mm = twoDigits(a.minute, 59);
    if (hh === null || mm === null) return { ok: false, message: s.errors.time };
    alarms.push({ weekdays: [...a.weekdays].sort((x, y) => x - y), time: `${hh}:${mm}` });
  }
  const value: AlarmSettings = { alarms, repeat: alarms.length === 0 ? null : draft.repeat };
  const r = alarmSchema.safeParse(value);
  if (!r.success) return { ok: false, message: r.error.issues[0]?.message ?? s.errors.invalid };
  return { ok: true, value };
}

/** 정한 알림이나 다시 알림이 있는가(만들기 화면에서 저장할지) */
export const hasAlarms = (v: AlarmSettings): boolean => v.alarms.length > 0 || v.repeat !== null;

/** 저장된 알림(challenge_alarms 행)과 다시 알림 두 칸을 편집 값으로 */
export function draftOfSettings(
  rows: readonly { weekdays: number[]; at_time: string }[],
  repeat: { intervalMin: number | null; count: number | null },
): AlarmDraft {
  const r = repeatSchema.safeParse(
    repeat.intervalMin === null || repeat.count === null
      ? null
      : { intervalMin: repeat.intervalMin, count: repeat.count },
  );
  return {
    alarms: rows.map((row) => ({
      weekdays: [...row.weekdays].sort((x, y) => x - y),
      hour: row.at_time.slice(0, 2),
      minute: row.at_time.slice(3, 5),
    })),
    repeat: r.success ? r.data : null,
  };
}

/** set_challenge_alarms 인자. 다시 알림을 끄면 두 값 모두 null */
export function toAlarmRpcArgs(challengeId: string, v: AlarmSettings) {
  return {
    p_challenge_id: challengeId,
    p_alarms: v.alarms.map((a) => ({ weekdays: a.weekdays, time: a.time })),
    p_repeat_interval_min: v.repeat?.intervalMin ?? null,
    p_repeat_count: v.repeat?.count ?? null,
  };
}

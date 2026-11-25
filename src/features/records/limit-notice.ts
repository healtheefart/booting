import { nextRecordAt, withQueuedRecords, type QueuedRecord } from '@/src/features/challenges';
import type { RecordContext } from './record-context';

// 촬영 전 기록 제한 안내(REC-R7, 설계 "엣지 케이스": 기록 제한에 걸림 → 촬영 전에 미리 확인).
// 서버 기록에 아직 올라가지 않은 대기열 기록을 더해서 판정한다. 최종 판단은 DB 트리거가 한다.

/** 다음에 기록할 수 있는 시각. 지금 기록할 수 있으면 null. */
export function blockedUntil(ctx: RecordContext, queued: readonly QueuedRecord[], now: Date): Date | null {
  return nextRecordAt(ctx.recordLimit, withQueuedRecords(ctx.myRecords, queued, ctx.challengeId), now);
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const kstParts = (d: Date) => {
  const k = new Date(d.getTime() + KST_OFFSET_MS);
  return {
    y: k.getUTCFullYear(),
    m: k.getUTCMonth() + 1,
    d: k.getUTCDate(),
    h: k.getUTCHours(),
    min: k.getUTCMinutes(),
  };
};

const kstDayNumber = (date: Date) => Math.floor((date.getTime() + KST_OFFSET_MS) / DAY_MS);

/** "오늘 오후 3시 20분", "내일 오전 4시", "11월 28일 오전 9시 30분" */
export function formatWhen(until: Date, now: Date): string {
  const p = kstParts(until);
  const diff = kstDayNumber(until) - kstDayNumber(now);
  const day = diff <= 0 ? '오늘' : diff === 1 ? '내일' : `${p.m}월 ${p.d}일`;
  const meridiem = p.h < 12 ? '오전' : '오후';
  const hour12 = p.h % 12 === 0 ? 12 : p.h % 12;
  const minute = p.min === 0 ? '' : ` ${p.min}분`;
  return `${day} ${meridiem} ${hour12}시${minute}`;
}

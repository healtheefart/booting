import { nextRecordAt, withQueuedRecords, type QueuedRecord } from '@/src/features/challenges';
import type { RecordContext } from './record-context';

// 촬영 전 기록 제한 안내(REC-R7, 설계 "엣지 케이스": 기록 제한에 걸림 → 촬영 전에 미리 확인).
// 서버 기록에 아직 올라가지 않은 대기열 기록을 더해서 판정한다. 최종 판단은 DB 트리거가 한다.

/** 다음에 기록할 수 있는 시각. 지금 기록할 수 있으면 null. */
export function blockedUntil(ctx: RecordContext, queued: readonly QueuedRecord[], now: Date): Date | null {
  return nextRecordAt(ctx.recordLimit, withQueuedRecords(ctx.myRecords, queued, ctx.challengeId), now);
}

// 시각 표기는 챌린지 탭 카드와 같이 쓰도록 src/lib/day-key로 옮겼다(#59).
export { formatWhen } from '@/src/lib/day-key';

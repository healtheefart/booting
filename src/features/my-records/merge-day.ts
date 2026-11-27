import type { MergeRunner } from '@/src/features/reel';

import { canMergeDay } from './day-detail';
import { strings } from './strings';
import type { MyDayClipRow } from './types';

/**
 * [이날 영상 합치기](MY-R5). 합치기가 끝나면 전역 바에서 저장·공유를 고른다(intent 'ask').
 * 돌려주는 message는 화면에 보여 줄 안내이고, null이면 시작했다는 뜻이다.
 * 이미 합치는 중이면 새로 시작하지 않는다(MY-R6, 동시에 하나만).
 */
export async function startDayMerge(
  runner: Pick<MergeRunner, 'start'>,
  dayKey: string,
  rows: MyDayClipRow[],
): Promise<{ message: string | null }> {
  if (!canMergeDay(rows)) return { message: strings.mergeNone };
  const res = await runner.start({ kind: 'day', dayKey, intent: 'ask' });
  return { message: res.ok ? null : strings.alreadyMerging };
}

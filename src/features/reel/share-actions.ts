import { displayTitle } from '@/src/features/challenges';

import { reelStrings } from './strings';
import type { MergeIntent, MergeRequest } from './merge/types';
import type { MergeRunner } from './merge/runner';
import type { ReelClip } from './types';

// 하루 영상 [저장]·[공유](REEL-R5~R7). 판단은 여기, 화면은 연결만 한다.

export type ReelTitle = { title: string; custom_title: string | null };

/** 보관 기간이 남은 클립이 하나라도 있어야 저장·공유할 수 있다(모두 만료면 비활성). */
export const canShareReel = (clips: ReelClip[]): boolean => clips.some((c) => !c.video_expired);

/** 파일 제목은 보는 사람 기준 `custom_title ?? title`. 제목을 모르면 대체 제목. */
export function reelMergeRequest(a: {
  challengeId: string;
  userId: string;
  dayKey: string;
  title: ReelTitle | null;
  intent: Exclude<MergeIntent, 'ask'>;
}): Extract<MergeRequest, { kind: 'reel' }> {
  return {
    kind: 'reel',
    challengeId: a.challengeId,
    userId: a.userId,
    dayKey: a.dayKey,
    title: a.title ? displayTitle({ title: a.title.title }, a.title) : reelStrings.fallbackTitle,
    intent: a.intent,
  };
}

/** 합치기를 시작한다. 이미 합치는 중이면 안내 문구를, 시작했으면 null을 돌려준다(동시에 하나만, MY-R6). */
export async function startReelMerge(
  runner: Pick<MergeRunner, 'start'>,
  a: Parameters<typeof reelMergeRequest>[0],
): Promise<{ message: string | null }> {
  const res = await runner.start(reelMergeRequest(a));
  return { message: res.ok ? null : reelStrings.alreadyMerging };
}

import type { ReelClip, Step } from './types';

// 하루 영상 이어보기 큐(REEL-R3, R10, R11). 플레이어 2개를 번갈아 쓰는 화면(Task 17)이 이 상태를 따른다.
// - play: index를 재생하고 preloadIndex를 미리 불러 둔다(재생할 수 있는 다음 클립, 없으면 null).
// - notice: 1.5초 동안 안내를 보여 준 뒤 화면이 onEnded()를 불러 다음으로 넘어간다.
// - 재생이 끝나면 onEnded(), 불러오지 못하면 onError(). 마지막 뒤에는 done.

const NOTICE_MS = 1500;

/** `startId`: 이 기록부터 재생한다(멤버별 하루 목록의 크게 보기, REEL-R16). 없거나 못 찾으면 처음부터. */
export function createPlayerQueue(
  clips: ReelClip[],
  startId: string | null = null,
): {
  current(): Step;
  onEnded(): Step;
  onError(): Step;
} {
  let index = Math.max(0, startId === null ? 0 : clips.findIndex((c) => c.record_id === startId));
  const failed = new Set<number>();

  const playable = (i: number): boolean => !clips[i]?.video_expired && !failed.has(i);

  const current = (): Step => {
    const clip = clips[index];
    if (!clip) return { kind: 'done' };
    if (clip.video_expired) return { kind: 'notice', index, message: '보관 기간이 지난 영상', ms: NOTICE_MS };
    if (failed.has(index)) return { kind: 'notice', index, message: '불러오지 못한 클립', ms: NOTICE_MS };
    let next: number | null = null;
    for (let i = index + 1; i < clips.length; i++) {
      if (playable(i)) {
        next = i;
        break;
      }
    }
    return { kind: 'play', index, preloadIndex: next };
  };

  return {
    current,
    onEnded() {
      if (index < clips.length) index += 1;
      return current();
    },
    onError() {
      if (current().kind === 'play') failed.add(index);
      return current();
    },
  };
}

/** 볼 수 있는 기록이 하나라도 있어야 하루 영상 진입점을 보여 준다(REEL-R9). */
export function hasReelEntry(count: number): boolean {
  return count > 0;
}

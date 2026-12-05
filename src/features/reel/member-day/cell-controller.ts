import { createPlayerQueue } from '../player-queue';
import type { ReelClip, Step } from '../types';

// 멤버별 하루 목록 한 칸의 이어보기(REEL-R16). 칸마다 재생기 하나로 그 사람의 클립을 차례로 재생한다.
// 보관 기간이 지난 클립·못 불러온 클립은 하루 영상처럼 잠깐 안내하고 건너뛴다(REEL-R10, R11).
// 칸이 화면에 다 보이는 동안 계속 재생하므로 마지막 뒤에는 처음부터 다시 돈다. 재생할 수 있는 클립이 하나도 없으면 멈춘다.
// 실패해도 로그를 남기지 않는다. 서명 URL·video_path·입력값이 기기 로그로 나가지 않게 한다(보안 검토 M7-T7).

export type CellPlayerLike = {
  replaceAsync(source: { uri: string }): Promise<void>;
  play(): void;
  pause(): void;
  currentTime: number;
};

type Timer = ReturnType<typeof setTimeout>;

export type CellControllerOptions = {
  clips: ReelClip[];
  /** video_path → 서명 URL */
  urls: Record<string, string>;
  player: CellPlayerLike;
  onStep: (step: Step) => void;
  /** 처음 재생할 기록(스크롤로 멈췄다가 다시 재생할 때 보던 클립부터). 한 바퀴 뒤에는 처음부터 */
  startId?: string | null;
  /** 불러오기·재생이 실패했을 때. 서명 URL이 만료됐을 수 있어 화면이 다시 받는다(REEL-R13) */
  onLoadError?: () => void;
  schedule?: (fn: () => void, ms: number) => Timer;
  cancel?: (timer: Timer) => void;
};

export function createCellController({
  clips,
  urls,
  player,
  onStep,
  startId = null,
  onLoadError,
  schedule = setTimeout,
  cancel = clearTimeout,
}: CellControllerOptions) {
  let queue = createPlayerQueue(clips, startId);
  let current: Step = { kind: 'done' };
  let timer: Timer | null = null;
  let alive = true;
  let token = 0;
  let playedAny = false;

  const apply = (next: Step): void => {
    if (!alive) return;
    if (timer !== null) cancel(timer);
    timer = null;
    token += 1;
    if (next.kind === 'done' && playedAny) {
      // 한 바퀴를 다 돌았으면 처음부터 다시 돈다.
      playedAny = false;
      queue = createPlayerQueue(clips);
      apply(queue.current());
      return;
    }
    current = next;
    onStep(next);
    if (next.kind !== 'play') {
      player.pause();
      if (next.kind === 'notice') timer = schedule(() => apply(queue.onEnded()), next.ms);
      return;
    }
    const path = clips[next.index]?.video_path;
    const uri = path ? urls[path] : undefined;
    if (!uri) {
      apply(queue.onError());
      return;
    }
    const mine = token;
    player.replaceAsync({ uri }).then(
      () => {
        if (!alive || mine !== token) return;
        player.currentTime = 0;
        player.play();
      },
      () => {
        if (!alive || mine !== token) return;
        onLoadError?.();
        apply(queue.onError());
      },
    );
  };

  return {
    start: () => apply(queue.current()),
    /** 재생기 playToEnd */
    onEnded: () => {
      if (current.kind !== 'play') return;
      playedAny = true;
      apply(queue.onEnded());
    },
    /** 재생기 statusChange error */
    onError: () => {
      if (current.kind !== 'play') return;
      onLoadError?.();
      apply(queue.onError());
    },
    stop: () => {
      alive = false;
      if (timer !== null) cancel(timer);
      timer = null;
      player.pause();
    },
  };
}

/** 소리 켠 칸만 소리를 낸다(REEL-R16). 재생기 속성을 바꾸는 일은 이 함수에만 둔다. */
export function setMuted(player: { muted: boolean }, muted: boolean): void {
  player.muted = muted;
}

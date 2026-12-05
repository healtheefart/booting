import type { ReelClip, Step } from '../types';
import { createCellController, type CellPlayerLike } from './cell-controller';

const clip = (id: string, expired = false): ReelClip => ({
  record_id: id,
  video_path: expired ? null : `g/${id}.mp4`,
  thumb_path: null,
  duration_ms: 0,
  captured_at: '2026-12-05T00:00:00Z',
  values: { amount: 12345 },
  video_expired: expired,
  memo: null,
});

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(
  clips: ReelClip[],
  urls: Record<string, string>,
  fail = new Set<string>(),
  extra: { startId?: string | null; onLoadError?: () => void } = {},
) {
  const steps: Step[] = [];
  const timers: (() => void)[] = [];
  const player: CellPlayerLike & { loaded: string[]; plays: number } = {
    loaded: [],
    plays: 0,
    currentTime: 5,
    replaceAsync: jest.fn(async ({ uri }: { uri: string }) => {
      player.loaded.push(uri);
      if (fail.has(uri)) throw new Error(`load failed ${uri}`);
    }),
    play: jest.fn(() => {
      player.plays += 1;
    }),
    pause: jest.fn(),
  };
  const ctrl = createCellController({
    clips,
    urls,
    player,
    onStep: (s) => steps.push(s),
    schedule: (fn) => {
      timers.push(fn);
      return 0 as unknown as ReturnType<typeof setTimeout>;
    },
    cancel: () => undefined,
    ...extra,
  });
  return { ctrl, steps, timers, player };
}

describe('member-day cell controller', () => {
  it('REEL-R16: 칸은 클립을 차례로 재생하고 마지막 뒤에는 처음부터 다시 돈다', async () => {
    const { ctrl, steps, player } = setup([clip('a'), clip('b')], {
      'g/a.mp4': 'https://u/a',
      'g/b.mp4': 'https://u/b',
    });
    ctrl.start();
    await flush();
    expect(player.loaded).toEqual(['https://u/a']);
    expect(player.plays).toBe(1);
    ctrl.onEnded();
    ctrl.onEnded();
    await flush();
    expect(steps.map((s) => (s.kind === 'play' ? s.index : s.kind))).toEqual([0, 1, 0]);
  });

  it('REEL-R16: 보관 기간이 지난 클립만 있는 칸은 안내 뒤 멈춘다', () => {
    const { ctrl, steps, timers } = setup([clip('a', true)], {});
    ctrl.start();
    expect(steps[0]).toMatchObject({ kind: 'notice', message: '보관 기간이 지난 영상' });
    timers.shift()?.();
    expect(steps[steps.length - 1]).toEqual({ kind: 'done' });
  });

  it('REEL-R16: 서명 실패·재생 실패 때 서명 URL·video_path·입력값을 로그에 남기지 않음', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => undefined),
    );
    // 재생 실패: 불러오기가 URL을 담은 오류로 실패해도 다음 클립으로 넘어가고 로그는 없다.
    const { ctrl, steps } = setup(
      [clip('a'), clip('b')],
      { 'g/a.mp4': 'https://u/a?token=secret', 'g/b.mp4': 'https://u/b' },
      new Set(['https://u/a?token=secret']),
    );
    ctrl.start();
    await flush();
    expect(steps[1]).toMatchObject({ kind: 'notice', message: '불러오지 못한 클립' });
    // 서명 실패: 서명 URL이 없는 클립도 같은 길로 건너뛴다.
    const noUrl = setup([clip('c')], {});
    noUrl.ctrl.start();
    expect(noUrl.steps[noUrl.steps.length - 1]).toMatchObject({ kind: 'notice', message: '불러오지 못한 클립' });
    // 서명 요청 실패는 queries.signCellPaths가 행 내용 없는 문장으로 바꿔 던진다.
    const { signCellPaths } = jest.requireActual<typeof import('./queries')>('./queries');
    const client = {
      storage: {
        from: () => ({
          createSignedUrls: async () => ({ data: null, error: { message: 'g/secret.mp4 denied' } }),
        }),
      },
    };
    const clips = [
      {
        recordId: 'r1',
        challengeId: 'c1',
        challengeTitle: 't',
        challengeIcon: null,
        videoPath: 'g/secret.mp4',
        thumbPath: null,
        capturedAt: '2026-12-05T00:00:00Z',
        memo: null,
        values: { amount: 12345 },
        fields: [],
      },
    ];
    await expect(signCellPaths(client as never, clips)).rejects.toThrow('서명 URL 실패');
    await signCellPaths(client as never, clips).catch((e: Error) => {
      expect(e.message).not.toMatch(/secret|12345/);
    });
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });

  it('stop 뒤에는 늦게 끝난 불러오기로 재생하지 않는다', async () => {
    const { ctrl, player } = setup([clip('a')], { 'g/a.mp4': 'https://u/a' });
    ctrl.start();
    ctrl.stop();
    await flush();
    expect(player.plays).toBe(0);
  });

  it('REEL-R16: 다시 재생하면 보던 클립부터 이어 간다', async () => {
    const { ctrl, steps } = setup(
      [clip('a'), clip('b')],
      { 'g/a.mp4': 'https://u/a', 'g/b.mp4': 'https://u/b' },
      new Set(),
      {
        startId: 'b',
      },
    );
    ctrl.start();
    await flush();
    expect(steps[0]).toMatchObject({ kind: 'play', index: 1 });
  });

  it('REEL-R13: 불러오기에 실패하면 서명 URL을 다시 받으라고 알린다', async () => {
    const onLoadError = jest.fn();
    const { ctrl } = setup([clip('a')], { 'g/a.mp4': 'https://u/a' }, new Set(['https://u/a']), { onLoadError });
    ctrl.start();
    await flush();
    expect(onLoadError).toHaveBeenCalledTimes(1);
  });
});

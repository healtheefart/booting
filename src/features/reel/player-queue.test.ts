import { createPlayerQueue, hasReelEntry } from './player-queue';
import type { ReelClip } from './types';

const clip = (id: string, video_expired = false): ReelClip => ({
  record_id: id,
  video_path: video_expired ? null : `g/c/${id}.mp4`,
  thumb_path: video_expired ? null : `g/c/${id}.jpg`,
  duration_ms: 3000,
  captured_at: '2026-11-23T00:00:00Z',
  values: {},
  video_expired,
  memo: null,
});

describe('createPlayerQueue', () => {
  it('REEL-R3: 재생 중 다음 클립 preload', () => {
    const q = createPlayerQueue([clip('a'), clip('b'), clip('c')]);
    expect(q.current()).toEqual({ kind: 'play', index: 0, preloadIndex: 1 });
    expect(q.onEnded()).toEqual({ kind: 'play', index: 1, preloadIndex: 2 });
    expect(q.current()).toEqual({ kind: 'play', index: 1, preloadIndex: 2 });
  });

  it('REEL-R3: 마지막 뒤 done', () => {
    const q = createPlayerQueue([clip('a'), clip('b')]);
    q.onEnded();
    expect(q.current()).toEqual({ kind: 'play', index: 1, preloadIndex: null });
    expect(q.onEnded()).toEqual({ kind: 'done' });
    expect(q.onEnded()).toEqual({ kind: 'done' });
  });

  it('REEL-R3: 클립이 1개면 미리 불러오기 없음', () => {
    expect(createPlayerQueue([clip('a')]).current()).toEqual({ kind: 'play', index: 0, preloadIndex: null });
  });

  it('REEL-R11: 만료 클립은 notice 후 다음', () => {
    const q = createPlayerQueue([clip('a'), clip('b', true), clip('c')]);
    expect(q.current()).toEqual({ kind: 'play', index: 0, preloadIndex: 2 });
    expect(q.onEnded()).toEqual({ kind: 'notice', index: 1, message: '보관 기간이 지난 영상', ms: 1500 });
    expect(q.onEnded()).toEqual({ kind: 'play', index: 2, preloadIndex: null });
  });

  it('REEL-R11: 첫 클립이 만료여도 notice부터 보여 준다', () => {
    const q = createPlayerQueue([clip('a', true), clip('b')]);
    expect(q.current()).toEqual({ kind: 'notice', index: 0, message: '보관 기간이 지난 영상', ms: 1500 });
    expect(q.onEnded()).toEqual({ kind: 'play', index: 1, preloadIndex: null });
  });

  it('REEL-R10: onError는 notice 후 다음, 전체 멈추지 않음', () => {
    const q = createPlayerQueue([clip('a'), clip('b'), clip('c')]);
    expect(q.onError()).toEqual({ kind: 'notice', index: 0, message: '불러오지 못한 클립', ms: 1500 });
    expect(q.current()).toEqual({ kind: 'notice', index: 0, message: '불러오지 못한 클립', ms: 1500 });
    expect(q.onEnded()).toEqual({ kind: 'play', index: 1, preloadIndex: 2 });
    expect(q.onEnded()).toEqual({ kind: 'play', index: 2, preloadIndex: null });
    expect(q.onEnded()).toEqual({ kind: 'done' });
  });

  it('REEL-R10: notice 중이거나 끝난 뒤의 onError는 상태를 바꾸지 않는다', () => {
    const q = createPlayerQueue([clip('a', true)]);
    expect(q.onError()).toEqual({ kind: 'notice', index: 0, message: '보관 기간이 지난 영상', ms: 1500 });
    q.onEnded();
    expect(q.onError()).toEqual({ kind: 'done' });
  });

  it('REEL-R9: 클립이 없으면 바로 done', () => {
    expect(createPlayerQueue([]).current()).toEqual({ kind: 'done' });
  });

  it('REEL-R16: 시작 클립을 주면 그 클립부터, 없는 id면 처음부터', () => {
    const clips = [clip('a'), clip('b'), clip('c')];
    expect(createPlayerQueue(clips, 'b').current()).toEqual({ kind: 'play', index: 1, preloadIndex: 2 });
    expect(createPlayerQueue(clips, 'zz').current()).toEqual({ kind: 'play', index: 0, preloadIndex: 1 });
    expect(createPlayerQueue(clips, null).current()).toEqual({ kind: 'play', index: 0, preloadIndex: 1 });
  });
});

describe('hasReelEntry', () => {
  it('REEL-R9: 0개면 진입점 없음', () => {
    expect(hasReelEntry(0)).toBe(false);
    expect(hasReelEntry(1)).toBe(true);
  });
});

import { MAX_PLAYING, playbackPlan, toggleSound } from './playback';

const base = {
  visibleIds: [] as string[],
  fullyVisibleIds: [] as string[],
  scrolling: false,
  reduceMotion: false,
  tapped: [] as string[],
  soundId: null as string | null,
};

describe('member-day playback', () => {
  it('REEL-R16: 다 보이는 칸만 최대 3칸 재생', () => {
    const plan = playbackPlan({
      ...base,
      visibleIds: ['a', 'b', 'c', 'd', 'e'],
      fullyVisibleIds: ['b', 'c', 'd', 'e'],
    });
    expect(MAX_PLAYING).toBe(3);
    expect(plan.playing).toEqual(['b', 'c', 'd']);
  });

  it('REEL-R16: 누른 칸은 일부만 보여도 재생하고 3칸을 넘지 않음', () => {
    const plan = playbackPlan({
      ...base,
      visibleIds: ['a', 'b', 'c', 'd'],
      fullyVisibleIds: ['b', 'c', 'd'],
      tapped: ['a'],
    });
    expect(plan.playing).toEqual(['a', 'b', 'c']);
  });

  it('REEL-R16: 스크롤 중에는 재생 없음', () => {
    const plan = playbackPlan({
      ...base,
      visibleIds: ['a', 'b'],
      fullyVisibleIds: ['a', 'b'],
      tapped: ['a'],
      scrolling: true,
      soundId: 'a',
    });
    expect(plan.playing).toEqual([]);
    // 화면에 남아 있으면 소리 고른 칸은 그대로 둔다(스크롤이 멈추면 다시 소리와 함께 재생)
    expect(plan.soundId).toBe('a');
  });

  it('REEL-R16: 동작 줄이기면 누른 칸만 재생', () => {
    const input = { ...base, visibleIds: ['a', 'b', 'c'], fullyVisibleIds: ['a', 'b', 'c'], reduceMotion: true };
    expect(playbackPlan(input).playing).toEqual([]);
    expect(playbackPlan({ ...input, tapped: ['b'] }).playing).toEqual(['b']);
  });

  it('REEL-R16: 소리는 고른 칸 하나만, 다른 칸 소리를 켜면 앞 칸은 꺼짐', () => {
    // 소리 아이콘을 누르기 전에는 어떤 칸도 소리가 없다
    expect(playbackPlan({ ...base, visibleIds: ['a'], fullyVisibleIds: ['a'] }).soundId).toBeNull();
    const first = toggleSound(null, 'a');
    expect(first).toBe('a');
    const second = toggleSound(first, 'b');
    expect(second).toBe('b');
    expect(toggleSound(second, 'b')).toBeNull();
    const plan = playbackPlan({ ...base, visibleIds: ['a', 'b'], fullyVisibleIds: ['a', 'b'], soundId: second });
    expect(plan.soundId).toBe('b');
  });

  it('REEL-R16: 소리 켠 칸이 화면 밖으로 나가면 soundId null', () => {
    const plan = playbackPlan({ ...base, visibleIds: ['b', 'c'], fullyVisibleIds: ['b', 'c'], soundId: 'a' });
    expect(plan.soundId).toBeNull();
  });

  it('REEL-R16: 화면 밖으로 나간 칸은 눌렀어도 재생하지 않음', () => {
    const plan = playbackPlan({
      ...base,
      visibleIds: ['b'],
      fullyVisibleIds: ['b'],
      tapped: ['a'],
      reduceMotion: true,
    });
    expect(plan.playing).toEqual([]);
  });

  it('REEL-R16: 소리 고른 칸은 누른 칸이 많아도 재생에서 밀리지 않음', () => {
    const plan = playbackPlan({
      ...base,
      visibleIds: ['a', 'b', 'c', 'd', 'e'],
      fullyVisibleIds: [],
      tapped: ['a', 'b', 'c', 'd', 'e'],
      soundId: 'a',
    });
    expect(plan.playing).toEqual(['a', 'd', 'e']);
    expect(plan.soundId).toBe('a');
  });
});

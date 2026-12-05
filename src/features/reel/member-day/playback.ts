// 멤버별 하루 목록의 재생 규칙(REEL-R16). 화면(MemberDayList)은 이 결과대로 칸마다 재생기를 만들고 내려놓는다.
// - 다 보이는 칸을 소리 없이 자동 재생, 동시에 최대 3칸. 누른 칸은 일부만 보여도 먼저 재생한다.
// - 스크롤하는 동안은 아무 칸도 재생하지 않는다. 동작 줄이기가 켜져 있으면 누른 칸만 재생한다.
// - 소리는 고른 칸 하나만. 그 칸이 화면 밖으로 나가면 소리 고른 칸은 없어진다.

export const MAX_PLAYING = 3;

export type PlaybackInput = {
  visibleIds: string[];
  fullyVisibleIds: string[];
  scrolling: boolean;
  reduceMotion: boolean;
  /** 사용자가 누른 칸(먼저 누른 것부터) */
  tapped: string[];
  soundId: string | null;
};

export function playbackPlan(input: PlaybackInput): { playing: string[]; soundId: string | null } {
  const visible = new Set(input.visibleIds);
  const soundId = input.soundId !== null && visible.has(input.soundId) ? input.soundId : null;
  if (input.scrolling) return { playing: [], soundId };
  // 나중에 누른 칸이 앞서도록 뒤에서부터 고른다.
  const tapped = [...input.tapped].reverse().filter((id) => visible.has(id));
  const auto = input.reduceMotion ? [] : input.fullyVisibleIds;
  const picked = new Set<string>();
  // 소리 고른 칸이 먼저다(소리 아이콘은 켜져 있는데 재생에서 밀려나지 않게).
  const sound = soundId !== null ? [soundId] : [];
  for (const id of [...sound, ...tapped, ...auto]) {
    if (picked.size >= MAX_PLAYING) break;
    picked.add(id);
  }
  // 화면 위에서 아래 순서로 돌려준다.
  const playing = input.visibleIds.filter((id) => picked.has(id));
  return { playing, soundId };
}

/** 소리 아이콘: 같은 칸을 다시 누르면 끄고, 다른 칸을 누르면 그 칸만 켠다. */
export function toggleSound(current: string | null, id: string): string | null {
  return current === id ? null : id;
}

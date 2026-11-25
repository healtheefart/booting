export type ReactionKind = 'thumbs_up' | 'heart' | 'clap' | 'fire' | 'laugh' | 'muscle';

export const REACTIONS: readonly { kind: ReactionKind; emoji: string; label: string }[] = [
  { kind: 'thumbs_up', emoji: '👍', label: '좋아요' },
  { kind: 'heart', emoji: '❤️', label: '하트' },
  { kind: 'clap', emoji: '👏', label: '박수' },
  { kind: 'fire', emoji: '🔥', label: '불꽃' },
  { kind: 'laugh', emoji: '😂', label: '웃음' },
  { kind: 'muscle', emoji: '💪', label: '힘내요' },
];

export type ReactionSummary = {
  kind: ReactionKind;
  emoji: string;
  label: string;
  count: number;
  mine: boolean;
};

export function summarizeReactions(rows: { kind: string; user_id: string }[], me: string): ReactionSummary[] {
  return REACTIONS.map((r) => {
    const ofKind = rows.filter((x) => x.kind === r.kind);
    return { ...r, count: ofKind.length, mine: ofKind.some((x) => x.user_id === me) };
  });
}

// 낙관적 업데이트: 새 배열을 돌려준다.
export function applyToggle(summary: ReactionSummary[], kind: ReactionKind): ReactionSummary[] {
  return summary.map((s) =>
    s.kind === kind ? { ...s, mine: !s.mine, count: Math.max(0, s.count + (s.mine ? -1 : 1)) } : s,
  );
}

import { applyToggle, REACTIONS, summarizeReactions } from './reactions';

describe('reactions', () => {
  it('SOC-R1: 6종 순서와 count·mine', () => {
    const s = summarizeReactions(
      [
        { kind: 'fire', user_id: 'me' },
        { kind: 'fire', user_id: 'b' },
        { kind: 'heart', user_id: 'b' },
      ],
      'me',
    );
    expect(s.map((x) => x.kind)).toEqual(['thumbs_up', 'heart', 'clap', 'fire', 'laugh', 'muscle']);
    expect(REACTIONS.map((r) => r.emoji)).toEqual(['👍', '❤️', '👏', '🔥', '😂', '💪']);
    expect(REACTIONS.map((r) => r.label)).toEqual(['좋아요', '하트', '박수', '불꽃', '웃음', '힘내요']);
    expect(s[3]).toMatchObject({ count: 2, mine: true });
    expect(s[1]).toMatchObject({ count: 1, mine: false });
    expect(s[0]).toMatchObject({ count: 0, mine: false });
  });

  it('SOC-R1: applyToggle 켜기·끄기(count ±1, mine 반전)', () => {
    const base = summarizeReactions([], 'me');
    const on = applyToggle(base, 'clap');
    expect(on[2]).toMatchObject({ count: 1, mine: true });
    expect(base[2]).toMatchObject({ count: 0, mine: false });
    const off = applyToggle(on, 'clap');
    expect(off[2]).toMatchObject({ count: 0, mine: false });
    const broken = applyToggle([{ ...base[0]!, mine: true, count: 0 }], 'thumbs_up');
    expect(broken[0]!.count).toBe(0);
  });

  it('SOC-R1: 모르는 kind 무시', () => {
    const s = summarizeReactions([{ kind: 'zzz', user_id: 'me' }], 'me');
    expect(s.every((x) => x.count === 0 && !x.mine)).toBe(true);
  });
});

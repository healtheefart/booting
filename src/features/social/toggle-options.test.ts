import { QueryClient, MutationObserver } from '@tanstack/react-query';

import { reactionToggleOptions } from './toggle-options';
import { toggleReaction } from './queries';
import { summarizeReactions } from './reactions';
import { socialKeys } from './queryKeys';
import type { SocialTarget } from './target';

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('./queries', () => ({ toggleReaction: jest.fn() }));

const target: SocialTarget = { type: 'day_reel', userId: 'u1', challengeId: 'c1', dayKey: '2026-11-25' };

describe('reactionToggleOptions', () => {
  it('SOC-R1: 같은 대상에 빠르게 두 번 눌러도 toggle_reaction 호출이 겹치지 않는다', async () => {
    const qc = new QueryClient();
    qc.setQueryData(socialKeys.reactions(target), summarizeReactions([], 'me'));
    let running = 0;
    let maxRunning = 0;
    const order: string[] = [];
    (toggleReaction as jest.Mock).mockImplementation(async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      order.push('start');
      await new Promise((r) => setTimeout(r, 10));
      order.push('end');
      running -= 1;
    });
    const options = reactionToggleOptions(qc, target);
    const a = new MutationObserver(qc, options);
    const b = new MutationObserver(qc, options);
    await Promise.all([a.mutate('heart'), b.mutate('heart')]);
    expect(maxRunning).toBe(1);
    expect(order).toEqual(['start', 'end', 'start', 'end']);
  });
});

import { QueryClient, MutationObserver } from '@tanstack/react-query';

import { splitMessageSocial } from './message-batch';
import { messageReactionToggleOptions, reactionToggleOptions } from './toggle-options';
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

describe('messageReactionToggleOptions', () => {
  const msgTarget: SocialTarget = { type: 'message', messageId: 'm1' };
  const key = socialKeys.messageBatch(['m1']);

  beforeEach(() => (toggleReaction as jest.Mock).mockReset());

  it('SOC-R1: 메시지 리액션은 묶음 캐시의 그 메시지 요약만 낙관적으로 바꾸고 서버를 부른 뒤 묶음을 다시 읽는다', async () => {
    const qc = new QueryClient();
    const spy = jest.spyOn(qc, 'invalidateQueries');
    qc.setQueryData(key, splitMessageSocial(['m1'], [], [], 'me'));
    (toggleReaction as jest.Mock).mockResolvedValue(undefined);
    const o = messageReactionToggleOptions(qc, key, 'm1', 'me');
    expect(await new MutationObserver(qc, o).mutate('heart')).toEqual({ ok: true });
    expect(toggleReaction).toHaveBeenCalledWith({}, msgTarget, 'heart');
    const data = qc.getQueryData<ReturnType<typeof splitMessageSocial>>(key);
    expect(data?.reactions.m1?.find((x) => x.kind === 'heart')?.mine).toBe(true);
    expect(spy).toHaveBeenCalledWith({ queryKey: key });
  });

  it('SOC-R1: 메시지 리액션 실패는 화면을 되돌리고 그래도 다시 읽는다', async () => {
    const qc = new QueryClient();
    const spy = jest.spyOn(qc, 'invalidateQueries');
    qc.setQueryData(key, splitMessageSocial(['m1'], [], [], 'me'));
    (toggleReaction as jest.Mock).mockRejectedValue(new Error('not_member'));
    const o = messageReactionToggleOptions(qc, key, 'm1', 'me');
    const r = await new MutationObserver(qc, o).mutate('heart');
    expect(r).toEqual({ ok: false, message: '그룹 멤버만 남길 수 있어요' });
    const data = qc.getQueryData<ReturnType<typeof splitMessageSocial>>(key);
    expect(data?.reactions.m1?.find((x) => x.kind === 'heart')?.mine).toBe(false);
    expect(spy).toHaveBeenCalledWith({ queryKey: key });
  });

  it('SOC-R1: 같은 메시지에 빠르게 두 번 눌러도 toggle_reaction 호출이 겹치지 않는다', async () => {
    const qc = new QueryClient();
    qc.setQueryData(key, splitMessageSocial(['m1'], [], [], 'me'));
    let running = 0;
    let maxRunning = 0;
    (toggleReaction as jest.Mock).mockImplementation(async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 10));
      running -= 1;
    });
    const o = messageReactionToggleOptions(qc, key, 'm1', 'me');
    await Promise.all([new MutationObserver(qc, o).mutate('heart'), new MutationObserver(qc, o).mutate('heart')]);
    expect(maxRunning).toBe(1);
  });
});

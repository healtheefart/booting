import { QueryClient, MutationObserver } from '@tanstack/react-query';

import { splitMessageSocial } from './message-batch';
import { messageReactionToggleOptions, reactionToggleOptions } from './toggle-options';
import { fetchMessageSocial, toggleReaction } from './queries';
import { summarizeReactions } from './reactions';
import { socialKeys } from './queryKeys';
import type { SocialTarget } from './target';

// 테스트가 만든 QueryClient는 끝에 비운다. gc 타이머가 남으면 jest 워커가 끝나지 않는다(#111).
const clients: QueryClient[] = [];
const newClient = () => {
  const c = new QueryClient();
  clients.push(c);
  return c;
};
afterEach(() => {
  for (const c of clients.splice(0)) c.clear();
});

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('./queries', () => ({ toggleReaction: jest.fn(), fetchMessageSocial: jest.fn() }));

const target: SocialTarget = { type: 'day_reel', userId: 'u1', challengeId: 'c1', dayKey: '2026-11-25' };

describe('reactionToggleOptions', () => {
  it('SOC-R1: 같은 대상에 빠르게 두 번 눌러도 toggle_reaction 호출이 겹치지 않는다', async () => {
    const qc = newClient();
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
  const key = socialKeys.messageBatch('g1');

  beforeEach(() => {
    (toggleReaction as jest.Mock).mockReset();
    (fetchMessageSocial as jest.Mock).mockReset();
    (fetchMessageSocial as jest.Mock).mockImplementation(async (_c: unknown, ids: string[]) =>
      splitMessageSocial(ids, [{ message_id: ids[0]!, kind: 'heart', user_id: 'me' }], [], 'me'),
    );
  });

  it('SOC-R1: 메시지 리액션은 묶음 캐시의 그 메시지 요약만 낙관적으로 바꾸고 서버를 부른 뒤 묶음을 다시 읽는다', async () => {
    const qc = newClient();
    const spy = jest.spyOn(qc, 'invalidateQueries');
    qc.setQueryData(key, splitMessageSocial(['m1'], [], [], 'me'));
    (toggleReaction as jest.Mock).mockResolvedValue(undefined);
    const o = messageReactionToggleOptions(qc, key, 'm1', 'me');
    expect(await new MutationObserver(qc, o).mutate('heart')).toEqual({ ok: true });
    expect(toggleReaction).toHaveBeenCalledWith({}, msgTarget, 'heart');
    const data = qc.getQueryData<ReturnType<typeof splitMessageSocial>>(key);
    expect(data?.reactions.m1?.find((x) => x.kind === 'heart')?.mine).toBe(true);
    // 끝나면 그 메시지 하나만 다시 읽어 합친다(묶음 전체를 다시 읽지 않는다)
    expect(fetchMessageSocial).toHaveBeenCalledTimes(1);
    expect(fetchMessageSocial).toHaveBeenCalledWith({}, ['m1'], 'me');
    expect(spy).not.toHaveBeenCalled();
  });

  it('SOC-R1: 메시지 리액션 실패는 화면을 되돌리고 그래도 다시 읽는다', async () => {
    const qc = newClient();
    const spy = jest.spyOn(qc, 'invalidateQueries');
    qc.setQueryData(key, splitMessageSocial(['m1'], [], [], 'me'));
    (toggleReaction as jest.Mock).mockRejectedValue(new Error('not_member'));
    const o = messageReactionToggleOptions(qc, key, 'm1', 'me');
    const r = await new MutationObserver(qc, o).mutate('heart');
    expect(r).toEqual({ ok: false, message: '그룹 멤버만 남길 수 있어요' });
    await new Promise((res) => setTimeout(res, 0)); // 다시 읽기(기다리지 않고 시작한 것)가 끝나길 기다린다
    const data = qc.getQueryData<ReturnType<typeof splitMessageSocial>>(key);
    // 실패 뒤에도 그 메시지를 서버 값으로 다시 읽는다(서버 값은 mock이 정한다)
    expect(fetchMessageSocial).toHaveBeenCalledWith({}, ['m1'], 'me');
    expect(spy).not.toHaveBeenCalled();
    expect(data?.reactions.m1?.find((x) => x.kind === 'heart')?.mine).toBe(true);
  });

  it('SOC-R1: 같은 메시지에 빠르게 두 번 눌러도 toggle_reaction 호출이 겹치지 않는다', async () => {
    const qc = newClient();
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

  it('SOC-R1: 묶음을 아직 못 읽었어도 서버를 부르고 끝나면 그 메시지를 읽는다(진행 중 조회를 취소하지 않는다)', async () => {
    const qc = newClient();
    const cancel = jest.spyOn(qc, 'cancelQueries');
    (toggleReaction as jest.Mock).mockResolvedValue(undefined);
    const o = messageReactionToggleOptions(qc, key, 'm1', 'me');
    expect(await new MutationObserver(qc, o).mutate('heart')).toEqual({ ok: true });
    expect(toggleReaction).toHaveBeenCalledWith({}, msgTarget, 'heart');
    expect(fetchMessageSocial).toHaveBeenCalledWith({}, ['m1'], 'me');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('SOC-R1: 그 메시지를 다시 읽지 못하면 묶음 전체를 무효화해 서버 값에 맞춘다', async () => {
    const qc = newClient();
    const spy = jest.spyOn(qc, 'invalidateQueries');
    qc.setQueryData(key, splitMessageSocial(['m1'], [], [], 'me'));
    (toggleReaction as jest.Mock).mockResolvedValue(undefined);
    (fetchMessageSocial as jest.Mock).mockRejectedValue(new Error('offline'));
    await new MutationObserver(qc, messageReactionToggleOptions(qc, key, 'm1', 'me')).mutate('heart');
    expect(spy).toHaveBeenCalledWith({ queryKey: key });
  });
});

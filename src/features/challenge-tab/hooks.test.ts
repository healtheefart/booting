import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useChallengeCards, useRefreshOnActive } from './hooks';
import { fetchMyCards } from './queries';
import { challengeTabKeys } from './queryKeys';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseQuery = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
}));
jest.mock('./queries', () => ({ fetchMyCards: jest.fn(async () => []) }));
jest.mock('react', () => ({ ...jest.requireActual('react'), useEffect: jest.fn() }));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled?: boolean };

describe('challenge-tab hooks', () => {
  it('CTAB-R2: 카드는 cards 키로 읽고, 키는 challenge-tab 접두어 아래다', async () => {
    useChallengeCards('u1');
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
    expect(o.queryKey).toEqual(['challenge-tab', 'cards', 'u1']);
    expect(challengeTabKeys.cards('u1').slice(0, 1)).toEqual(['challenge-tab']);
    expect(o.enabled).toBe(true);
    await o.queryFn();
    expect(fetchMyCards).toHaveBeenCalledWith(mockClient);
  });

  it('AUTH-R9: 로그인 전에는 읽지 않는다', () => {
    useChallengeCards(null);
    expect((mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions).enabled).toBe(false);
  });

  it('CTAB-R2: 앱이 앞으로 올 때(active) 다시 읽고, 정리하면 구독을 푼다', () => {
    const remove = jest.fn();
    const listeners: ((s: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, l: (s: string) => void) => {
      listeners.push(l);
      return { remove };
    }) as never);
    const refetch = jest.fn();
    useRefreshOnActive(refetch);
    const effect = (useEffect as jest.Mock).mock.calls.at(-1)?.[0] as () => () => void;
    const cleanup = effect();
    listeners[0]?.('background');
    expect(refetch).not.toHaveBeenCalled();
    listeners[0]?.('active');
    expect(refetch).toHaveBeenCalledTimes(1);
    cleanup();
    expect(remove).toHaveBeenCalled();
  });
});

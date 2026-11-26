import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useCanRecordNow, useChallengeCards, useRefreshOnActive } from './hooks';
import { cardRow } from './test-row';
import { fetchMyCards } from './queries';
import { challengeTabKeys } from './queryKeys';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseQuery = jest.fn((o: unknown) => o);
const mockQc = { fetchQuery: jest.fn(async (o: { queryFn: () => Promise<unknown> }) => o.queryFn()) };
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
  useQueryClient: () => mockQc,
}));
jest.mock('./queries', () => ({ fetchMyCards: jest.fn(async () => []) }));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: jest.fn(),
  useCallback: (f: unknown) => f,
  useRef: (v: unknown) => ({ current: v }),
}));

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

  it('SOC-R3: 기록할 수 있는지는 카드를 새로 읽어 카드 버튼 규칙으로 판정한다', async () => {
    (fetchMyCards as jest.Mock).mockResolvedValue([
      cardRow({ challenge_id: 'c1' }),
      cardRow({ challenge_id: 'c2', record_limit: { mode: 'per_day', value: 1 } }),
    ]);
    const queued = [{ id: 'q', challengeId: 'c2', capturedAt: new Date().toISOString(), state: 'pending' as const }];
    const can = useCanRecordNow('u1', queued);
    (useEffect as jest.Mock).mock.calls.at(-1)?.[0]();
    await expect(can('c1')).resolves.toBe(true);
    await expect(can('c2')).resolves.toBe(false);
    expect(mockQc.fetchQuery).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['challenge-tab', 'cards', 'u1'], staleTime: 0 }),
    );
    expect(fetchMyCards).toHaveBeenCalledWith(mockClient);
    await expect(useCanRecordNow(null, [])('c1')).resolves.toBe(false);
  });
});

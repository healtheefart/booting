import { useReel, useReelTitle } from './hooks';
import { fetchReelTitle } from './title';
import { fetchReel } from './queries';
import { reelKeys } from './queryKeys';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseQuery = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
}));
jest.mock('./title', () => ({ fetchReelTitle: jest.fn(async () => null) }));
jest.mock('./queries', () => ({ fetchReel: jest.fn(async () => null), resignPath: jest.fn() }));

type QueryOptions = {
  queryKey: unknown;
  queryFn: () => Promise<unknown>;
  enabled?: boolean;
  gcTime?: number;
  staleTime?: number;
  refetchOnReconnect?: boolean;
  refetchOnWindowFocus?: boolean;
};

describe('reel hooks', () => {
  it('REEL-R1: 하루 영상은 (챌린지, 사용자, day) 키로 읽는다', async () => {
    useReel('c1', 'u1', '2026-11-25');
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
    expect(o.queryKey).toEqual(reelKeys.day('c1', 'u1', '2026-11-25'));
    expect(o.queryKey).toEqual(['reel', 'c1', 'u1', '2026-11-25']);
    await o.queryFn();
    expect(fetchReel).toHaveBeenCalledWith(mockClient, 'c1', 'u1', '2026-11-25', null);
  });

  it('MY-R4: 보는 사람 id를 넘기면 그대로 읽기 함수에 전한다(내 영상 판정용)', async () => {
    useReel('c1', 'u1', '2026-11-25', 'u1');
    await (mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions).queryFn();
    expect(fetchReel).toHaveBeenLastCalledWith(mockClient, 'c1', 'u1', '2026-11-25', 'u1');
  });

  it('REEL-R13: 서명 URL이 오래 남지 않게 캐시를 바로 비운다', () => {
    useReel('c1', 'u1', '2026-11-25');
    expect((mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions).gcTime).toBe(0);
  });

  it('REEL-R3: 화면에 있는 동안 다시 읽지 않아 재생이 처음부터 다시 시작되지 않는다', () => {
    useReel('c1', 'u1', '2026-11-25');
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
    expect(o.staleTime).toBe(Infinity);
    expect(o.refetchOnReconnect).toBe(false);
    expect(o.refetchOnWindowFocus).toBe(false);
  });

  it('REEL-R1: day 형식이 틀리면 읽지 않는다', () => {
    useReel('c1', 'u1', 'bad');
    expect((mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions).enabled).toBe(false);
  });

  it('REEL-R6: 파일 제목은 (챌린지, 사용자, day, 보는 사람)으로 읽고 보는 사람을 모르면 읽지 않는다', async () => {
    useReelTitle('c1', 'u1', '2026-11-25', 'me');
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
    expect(o.enabled).toBe(true);
    await o.queryFn();
    expect(fetchReelTitle).toHaveBeenCalledWith(mockClient, 'c1', 'u1', '2026-11-25', 'me');
    useReelTitle('c1', 'u1', '2026-11-25', null);
    expect((mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions).enabled).toBe(false);
  });
});

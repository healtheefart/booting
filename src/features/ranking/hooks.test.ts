import { useRanking } from './hooks';
import { fetchRanking } from './queries';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseQuery = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
}));
jest.mock('./queries', () => ({ fetchRanking: jest.fn(async () => []) }));

describe('useRanking', () => {
  it('RANK-R6: ranking 키로 challenge_ranking을 읽는다', async () => {
    useRanking('c1');
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as { queryKey: unknown; queryFn: () => Promise<unknown> };
    expect(o.queryKey).toEqual(['ranking', 'c1']);
    await o.queryFn();
    expect(fetchRanking).toHaveBeenCalledWith(mockClient, 'c1');
  });
});

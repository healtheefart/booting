import { fetchNudgeTargets, sendNudge } from './nudge-queries';
import { useNudgeTargets, useSendNudge } from './use-nudge';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseQuery = jest.fn((o: unknown) => o);
const mockUseMutation = jest.fn((o: unknown) => o);
const mockQc = { invalidateQueries: jest.fn() };
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => mockQc,
}));
jest.mock('./nudge-queries', () => ({
  fetchNudgeTargets: jest.fn(async () => ({})),
  sendNudge: jest.fn(async () => undefined),
}));

describe('nudge hooks', () => {
  it('SOC-R10: 대상 상태는 nudge-targets 키로, 참여자일 때만 읽는다', async () => {
    useNudgeTargets('c1', true);
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as {
      queryKey: unknown;
      queryFn: () => Promise<unknown>;
      enabled: boolean;
    };
    expect(o.queryKey).toEqual(['social', 'nudge-targets', 'c1']);
    expect(o.enabled).toBe(true);
    await o.queryFn();
    expect(fetchNudgeTargets).toHaveBeenCalledWith(mockClient, 'c1');
    useNudgeTargets('c1', false);
    expect((mockUseQuery.mock.calls.at(-1)?.[0] as { enabled: boolean }).enabled).toBe(false);
  });

  it('SOC-R3: 찌르기는 send_nudge를 부르고 성공·실패 뒤 대상 상태를 다시 읽는다', async () => {
    useSendNudge('c1');
    const m = mockUseMutation.mock.calls.at(-1)?.[0] as {
      mutationFn: (u: string) => Promise<void>;
      onSettled: () => unknown;
    };
    await m.mutationFn('u2');
    expect(sendNudge).toHaveBeenCalledWith(mockClient, 'c1', 'u2');
    m.onSettled();
    expect(mockQc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['social', 'nudge-targets', 'c1'] });
  });
});

import { useNotifySettings } from './hooks';
import { notifyKeys } from './queryKeys';

// useNotifySettings가 쿼리·저장·세션을 제대로 잇는지 본다. 낙관적 반영·되돌림 자체는 hooks.test.ts가 본다.
const mockRpc = jest.fn(async (_n: string, _a: unknown) => ({ error: null as unknown }));
const mockMaybeSingle = jest.fn(async () => ({
  data: { notify_chat: false, notify_challenge: true, notify_note: true } as unknown,
  error: null as unknown,
}));
const mockClient = {
  rpc: mockRpc,
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mockMaybeSingle }) }) }),
};
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));

const mockSession = { current: { userId: 'u1' } as { userId: string } | null };
jest.mock('@/src/features/auth', () => ({ useSession: () => ({ session: mockSession.current }) }));

type QueryOpts = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled: boolean };
type MutationOpts = { mutationFn: (p: unknown) => Promise<void> };
const mockQueryResult = { current: { data: undefined as unknown } };
const mockMutateAsync = jest.fn(async (_p: unknown) => undefined);
const mockMutationResult = { current: { isError: false, mutateAsync: mockMutateAsync } };
const mockUseQuery = jest.fn((_o: QueryOpts) => mockQueryResult.current);
const mockUseMutation = jest.fn((_o: MutationOpts) => mockMutationResult.current);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: QueryOpts) => mockUseQuery(o),
  useMutation: (o: MutationOpts) => mockUseMutation(o),
  useQueryClient: () => ({}),
}));

beforeEach(() => {
  mockSession.current = { userId: 'u1' };
  mockQueryResult.current = { data: undefined };
  mockMutationResult.current = { isError: false, mutateAsync: mockMutateAsync };
  jest.clearAllMocks();
});

describe('useNotifySettings', () => {
  it('SOC-R15: 읽기 전에는 모두 켜짐으로 보이고 ready가 false다', () => {
    const s = useNotifySettings();
    expect(s).toMatchObject({ chat: true, challenge: true, note: true, ready: false, failed: false });
  });

  it('SOC-R15: 본인 설정을 읽어 보여 준다', async () => {
    mockQueryResult.current = { data: { chat: false, challenge: true, note: false } };
    const s = useNotifySettings();
    expect(s).toMatchObject({ chat: false, challenge: true, note: false, ready: true });

    const opts = mockUseQuery.mock.calls.at(-1)![0];
    expect(opts.queryKey).toEqual(notifyKeys.settings('u1'));
    expect(opts.enabled).toBe(true);
    await expect(opts.queryFn()).resolves.toEqual({ chat: false, challenge: true, note: true });
  });

  it('SOC-R15: 로그인 전에는 읽지 않는다', () => {
    mockSession.current = null;
    useNotifySettings();
    expect(mockUseQuery.mock.calls.at(-1)![0].enabled).toBe(false);
  });

  it('SOC-R15: set은 바뀐 칸만 RPC로 저장하고 저장 실패를 failed로 알린다', async () => {
    const s = useNotifySettings();
    await s.set({ note: false });
    expect(mockMutateAsync).toHaveBeenCalledWith({ note: false });

    await mockUseMutation.mock.calls.at(-1)![0].mutationFn({ chat: false });
    expect(mockRpc).toHaveBeenCalledWith('set_notify_settings', { p_chat: false, p_challenge: null, p_note: null });

    mockMutationResult.current = { isError: true, mutateAsync: mockMutateAsync };
    expect(useNotifySettings().failed).toBe(true);
  });
});

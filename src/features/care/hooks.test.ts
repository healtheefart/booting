import {
  useAcknowledge,
  useCancelCare,
  useCareList,
  useCareReminder,
  useCareStopped,
  useReceiverReachable,
  useResumeCare,
  useSendCare,
  useStopCare,
} from './hooks';

// 훅 연결부가 키와 읽기·쓰기 함수에 제대로 이어졌는지 확인한다. 쿼리 라이브러리와 서버 호출은 가짜로 바꾼다.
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
jest.mock('./queries', () => ({
  fetchCareList: jest.fn(async () => []),
  fetchCareReminder: jest.fn(async () => null),
  fetchCareStopped: jest.fn(async () => false),
  fetchReceiverReachable: jest.fn(async () => true),
  sendCare: jest.fn(async () => ({ reminderId: 'r1', mayNotReceive: false })),
  acknowledgeReminder: jest.fn(async () => undefined),
  stopCareFrom: jest.fn(async () => undefined),
  resumeCareFrom: jest.fn(async () => undefined),
  cancelCare: jest.fn(async () => undefined),
}));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled?: boolean; retry?: boolean };
type MutationOptions = { mutationFn: (v: unknown) => Promise<unknown> };
const lastQuery = () => mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
const lastMutation = () => mockUseMutation.mock.calls.at(-1)?.[0] as MutationOptions;
const q = () => jest.requireMock('./queries') as Record<string, jest.Mock>;

describe('care hooks', () => {
  it('CARE-R7: 목록과 상세는 careKeys로 읽고, 상세는 세션이 있을 때만 읽는다', async () => {
    useCareList('g1');
    expect(lastQuery().queryKey).toEqual(['care', 'list', 'g1']);
    await lastQuery().queryFn();
    expect(q().fetchCareList).toHaveBeenCalledWith(mockClient, 'g1');

    useCareReminder('r1', null);
    expect(lastQuery().enabled).toBe(false);
    useCareReminder('r1', 'me');
    expect(lastQuery().queryKey).toEqual(['care', 'detail', 'r1']);
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(q().fetchCareReminder).toHaveBeenCalledWith(mockClient, 'r1', 'me');
  });

  it('CARE-R9/R17: 그만 받는 중은 enabled일 때만 읽는다', async () => {
    useCareStopped('g1', 's1', false);
    expect(lastQuery().enabled).toBe(false);
    useCareStopped('g1', 's1', true);
    expect(lastQuery().queryKey).toEqual(['care', 'stopped', 'g1', 's1']);
    await lastQuery().queryFn();
    expect(q().fetchCareStopped).toHaveBeenCalledWith(mockClient, 'g1', 's1');
  });

  it('CARE-R13: 받는 사람을 고른 뒤에만 읽고 자동 재시도하지 않는다', async () => {
    useReceiverReachable('g1', null);
    expect(lastQuery().enabled).toBe(false);
    useReceiverReachable('g1', 'u1');
    expect(lastQuery().queryKey).toEqual(['care', 'reachable', 'g1', 'u1']);
    expect(lastQuery().retry).toBe(false);
    await lastQuery().queryFn();
    expect(q().fetchReceiverReachable).toHaveBeenCalledWith(mockClient, 'g1', 'u1');
  });

  it('CARE-R1, R4, R9, R17, R18: 뮤테이션은 서버 함수에 이어진다', async () => {
    const input = { receiverId: 'u1', message: '약 드세요', emoji: null, repeatIntervalMin: 10, maxRepeats: 3 };
    useSendCare('g1');
    await lastMutation().mutationFn(input);
    expect(q().sendCare).toHaveBeenCalledWith(mockClient, 'g1', input);

    useAcknowledge();
    await lastMutation().mutationFn({ groupId: 'g1', reminderId: 'r1' });
    expect(q().acknowledgeReminder).toHaveBeenCalledWith(mockClient, 'r1');

    useStopCare();
    await lastMutation().mutationFn({ groupId: 'g1', reminderId: 'r1', senderId: 's1' });
    expect(q().stopCareFrom).toHaveBeenCalledWith(mockClient, 'g1', 's1');

    useResumeCare();
    await lastMutation().mutationFn({ groupId: 'g1', reminderId: 'r1', senderId: 's1' });
    expect(q().resumeCareFrom).toHaveBeenCalledWith(mockClient, 'g1', 's1');

    useCancelCare();
    await lastMutation().mutationFn({ groupId: 'g1', reminderId: 'r1' });
    expect(q().cancelCare).toHaveBeenCalledWith(mockClient, 'r1');
  });
});

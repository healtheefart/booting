import {
  useCanManageChallenge,
  useChallengeDetail,
  useCreateChallenge,
  useDeleteChallenge,
  useJoinChallenge,
  useLeaveChallenge,
  useSetCustomTitle,
  useUpdateChallenge,
} from './hooks';
import {
  canManageChallenge,
  createChallenge,
  deleteChallenge,
  fetchChallengeDetail,
  joinChallenge,
  leaveChallenge,
  setCustomTitle,
  updateChallenge,
} from './queries';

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
  fetchChallengeDetail: jest.fn(async () => null),
  createChallenge: jest.fn(async () => 'cid'),
  joinChallenge: jest.fn(async () => undefined),
  leaveChallenge: jest.fn(async () => undefined),
  setCustomTitle: jest.fn(async () => undefined),
  canManageChallenge: jest.fn(async () => true),
  updateChallenge: jest.fn(async () => undefined),
  deleteChallenge: jest.fn(async () => undefined),
}));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled?: boolean };
type MutationOptions = { mutationFn: (v: never) => Promise<unknown> };
const lastQuery = () => mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
const lastMutation = () => mockUseMutation.mock.calls.at(-1)?.[0] as MutationOptions;

describe('challenges hooks', () => {
  it('CHL-R6~R10: 상세는 챌린지 id 아래 키로 읽고 사용자를 모르면 읽지 않는다', async () => {
    useChallengeDetail('c1', 'u1');
    expect(lastQuery().queryKey).toEqual(['challenges', 'detail', 'c1']);
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(fetchChallengeDetail).toHaveBeenCalledWith(mockClient, 'c1', 'u1');
    useChallengeDetail('c1', null);
    expect(lastQuery().enabled).toBe(false);
  });

  it('CHL-R1, R6, R13, R16: 뮤테이션은 서버 함수에 이어진다', async () => {
    useCreateChallenge();
    await lastMutation().mutationFn({ group_id: 'g1' } as never);
    expect(createChallenge).toHaveBeenCalledWith(mockClient, { group_id: 'g1' });

    useJoinChallenge();
    await lastMutation().mutationFn('c1' as never);
    expect(joinChallenge).toHaveBeenCalledWith(mockClient, 'c1');

    useLeaveChallenge();
    await lastMutation().mutationFn('c1' as never);
    expect(leaveChallenge).toHaveBeenCalledWith(mockClient, 'c1');

    useSetCustomTitle();
    await lastMutation().mutationFn({ challengeId: 'c1', title: '내 운동' } as never);
    expect(setCustomTitle).toHaveBeenCalledWith(mockClient, 'c1', '내 운동');
  });

  it('CHL-R11, R12: 수정 권한 쿼리와 수정·삭제 뮤테이션은 서버 함수에 이어진다', async () => {
    useCanManageChallenge('c1', 'u1');
    expect(lastQuery().queryKey).toEqual(['challenges', 'can-manage', 'c1']);
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(canManageChallenge).toHaveBeenCalledWith(mockClient, 'c1');
    useCanManageChallenge('c1', null);
    expect(lastQuery().enabled).toBe(false);

    useUpdateChallenge();
    await lastMutation().mutationFn({ challengeId: 'c1', patch: { title: 'x' } } as never);
    expect(updateChallenge).toHaveBeenCalledWith(mockClient, 'c1', { title: 'x' });

    useDeleteChallenge();
    await lastMutation().mutationFn('c1' as never);
    expect(deleteChallenge).toHaveBeenCalledWith(mockClient, 'c1');
  });
});

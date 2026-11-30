import { fetchGroup, fetchGroupChallenges, fetchGroupMembers, fetchMyGroups, previewInvite } from './queries';
import { createSignedUrlMap } from '@/src/lib/storage-urls';
import {
  useAcceptInvite,
  useAvatarUrls,
  useCreateGroup,
  useCreateInvite,
  useGroup,
  useGroupChallenges,
  useDeleteGroup,
  useGroupBans,
  useGroupMembers,
  useInvitePreview,
  useKickMember,
  useLeaveGroup,
  useMyGroups,
  useRenameGroup,
  useTransferOwner,
  useUnbanMember,
} from './hooks';

// 훅 연결부가 키와 읽기·쓰기 함수에 제대로 이어졌는지 확인한다. 쿼리 라이브러리와 서버 호출은 가짜로 바꾼다.
const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseQuery = jest.fn((o: unknown) => o);
const mockUseMutation = jest.fn((o: unknown) => o);
const mockQc = { invalidateQueries: jest.fn(), removeQueries: jest.fn() };
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => mockQc,
}));
jest.mock('@/src/lib/storage-urls', () => ({ createSignedUrlMap: jest.fn(async () => ({})) }));
jest.mock('./queries', () => ({
  fetchMyGroups: jest.fn(async () => []),
  fetchGroup: jest.fn(async () => null),
  fetchGroupMembers: jest.fn(async () => []),
  fetchGroupChallenges: jest.fn(async () => []),
  previewInvite: jest.fn(async () => null),
  createGroup: jest.fn(async () => 'gid'),
  createInvite: jest.fn(async () => 'code'),
  acceptInvite: jest.fn(async () => 'gid'),
  leaveGroup: jest.fn(async () => undefined),
  renameGroup: jest.fn(async () => undefined),
  kickMember: jest.fn(async () => undefined),
  transferOwner: jest.fn(async () => undefined),
  deleteGroup: jest.fn(async () => undefined),
  unbanMember: jest.fn(async () => undefined),
  fetchGroupBans: jest.fn(async () => []),
}));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled?: boolean; retry?: boolean };
type MutationOptions = { mutationFn: (v: never) => Promise<unknown> };
const lastQuery = () => mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
const lastMutation = () => mockUseMutation.mock.calls.at(-1)?.[0] as MutationOptions;

describe('groups hooks', () => {
  it('GRP-R2: 그룹 목록은 list 키로 읽는다', async () => {
    useMyGroups();
    expect(lastQuery().queryKey).toEqual(['groups', 'list']);
    await lastQuery().queryFn();
    expect(fetchMyGroups).toHaveBeenCalledWith(mockClient);
  });

  it('GRP-R3: 그룹·멤버·챌린지는 그룹 id 아래 키로 읽는다', async () => {
    useGroup('g1');
    expect(lastQuery().queryKey).toEqual(['groups', 'group', 'g1', 'detail']);
    await lastQuery().queryFn();
    expect(fetchGroup).toHaveBeenCalledWith(mockClient, 'g1');

    useGroupMembers('g1');
    expect(lastQuery().queryKey).toEqual(['groups', 'group', 'g1', 'members']);
    await lastQuery().queryFn();
    expect(fetchGroupMembers).toHaveBeenCalledWith(mockClient, 'g1');

    useGroupChallenges('g1');
    expect(lastQuery().queryKey).toEqual(['groups', 'group', 'g1', 'challenges']);
    await lastQuery().queryFn();
    expect(fetchGroupChallenges).toHaveBeenCalledWith(mockClient, 'g1');
  });

  it('GRP-R16: 그룹 id가 아직 없으면 멤버를 읽지 않는다', () => {
    useGroupMembers('');
    expect(lastQuery().enabled).toBe(false);
    useGroupMembers('g1');
    expect(lastQuery().enabled).toBe(true);
  });

  it('GRP-R6: 초대 미리보기는 enabled를 따르고 자동 재시도하지 않는다', async () => {
    useInvitePreview('abc', false);
    expect(lastQuery().enabled).toBe(false);
    expect(lastQuery().retry).toBe(false);
    useInvitePreview('abc', true);
    expect(lastQuery().queryKey).toEqual(['groups', 'invite', 'abc']);
    await lastQuery().queryFn();
    expect(previewInvite).toHaveBeenCalledWith(mockClient, 'abc');
  });

  it('GRP-R1, R4, R6, R10: 뮤테이션은 서버 함수에 이어진다', async () => {
    const { createGroup, createInvite, acceptInvite, leaveGroup } = jest.requireMock('./queries') as Record<
      string,
      jest.Mock
    >;
    useCreateGroup();
    await lastMutation().mutationFn('가족' as never);
    expect(createGroup).toHaveBeenCalledWith(mockClient, '가족');

    useCreateInvite();
    await lastMutation().mutationFn('g1' as never);
    expect(createInvite).toHaveBeenCalledWith(mockClient, 'g1');

    useAcceptInvite();
    await lastMutation().mutationFn('abc' as never);
    expect(acceptInvite).toHaveBeenCalledWith(mockClient, 'abc');

    useLeaveGroup();
    await lastMutation().mutationFn('g1' as never);
    expect(leaveGroup).toHaveBeenCalledWith(mockClient, 'g1');
  });

  it('GRP-R12~R15, R20: 관리 훅은 서버 함수에 이어진다', async () => {
    const q = jest.requireMock('./queries') as Record<string, jest.Mock>;
    useRenameGroup();
    await lastMutation().mutationFn({ groupId: 'g1', name: '새' } as never);
    expect(q.renameGroup).toHaveBeenCalledWith(mockClient, 'g1', '새');
    useKickMember();
    await lastMutation().mutationFn({ groupId: 'g1', userId: 'u1' } as never);
    expect(q.kickMember).toHaveBeenCalledWith(mockClient, 'g1', 'u1');
    useTransferOwner();
    await lastMutation().mutationFn({ groupId: 'g1', userId: 'u1' } as never);
    expect(q.transferOwner).toHaveBeenCalledWith(mockClient, 'g1', 'u1');
    useDeleteGroup();
    await lastMutation().mutationFn('g1' as never);
    expect(q.deleteGroup).toHaveBeenCalledWith(mockClient, 'g1');
    useUnbanMember();
    await lastMutation().mutationFn({ groupId: 'g1', userId: 'u1' } as never);
    expect(q.unbanMember).toHaveBeenCalledWith(mockClient, 'g1', 'u1');
  });

  it('GRP-R20: 내보낸 멤버 목록은 bans 키로 읽는다', async () => {
    useGroupBans('g1');
    expect(lastQuery().queryKey).toEqual(['groups', 'group', 'g1', 'bans']);
    await lastQuery().queryFn();
    expect(jest.requireMock('./queries').fetchGroupBans).toHaveBeenCalledWith(mockClient, 'g1');
  });

  it('GRP-R9: 아바타 서명 URL은 중복·빈 값을 빼고 정렬한 경로로 한 번에 받는다', async () => {
    useAvatarUrls(['b/avatar.jpg', null, 'a/avatar.jpg', 'b/avatar.jpg']);
    expect(lastQuery().queryKey).toEqual(['groups', 'avatars', 'a/avatar.jpg', 'b/avatar.jpg']);
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(createSignedUrlMap).toHaveBeenCalledWith(mockClient, 'avatars', ['a/avatar.jpg', 'b/avatar.jpg']);
    useAvatarUrls([null]);
    expect(lastQuery().enabled).toBe(false);
  });
});

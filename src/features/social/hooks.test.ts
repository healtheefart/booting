import {
  useAddComment,
  useComments,
  useDeleteComment,
  useIsMember,
  useMessageSocial,
  useReactions,
  useToggleMessageReaction,
  useToggleReaction,
} from './hooks';
import {
  addComment,
  deleteComment,
  fetchComments,
  fetchIsMember,
  fetchMessageSocial,
  fetchReactions,
  toggleReaction,
} from './queries';
import { summarizeReactions } from './reactions';
import { socialKeys } from './queryKeys';
import { targetKey, type SocialTarget } from './target';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
jest.mock('./queries', () => ({
  fetchReactions: jest.fn(async () => []),
  toggleReaction: jest.fn(async () => {}),
  fetchComments: jest.fn(async () => []),
  addComment: jest.fn(async () => {}),
  deleteComment: jest.fn(async () => {}),
  fetchIsMember: jest.fn(async () => true),
  fetchMessageSocial: jest.fn(async () => ({ reactions: {}, commentCounts: {} })),
}));

const mockCache = new Map<string, unknown>();
const mockQueryClient = {
  getQueryData: jest.fn((k: readonly unknown[]) => mockCache.get(JSON.stringify(k))),
  setQueryData: jest.fn((k: readonly unknown[], v: unknown) => void mockCache.set(JSON.stringify(k), v)),
  invalidateQueries: jest.fn(async () => {}),
  cancelQueries: jest.fn(async () => {}),
};
const mockUseQuery = jest.fn((o: unknown) => o);
const mockUseMutation = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  useQuery: (o: unknown) => mockUseQuery(o),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => mockQueryClient,
}));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled?: boolean };
type MutationOptions = { mutationFn: (v: never) => Promise<unknown>; onSuccess?: () => unknown };
const lastQuery = () => mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;
const lastMutation = () => mockUseMutation.mock.calls.at(-1)?.[0] as MutationOptions;

const target: SocialTarget = { type: 'day_reel', userId: 'u1', challengeId: 'c1', dayKey: '2026-11-25' };

beforeEach(() => {
  mockCache.clear();
  jest.clearAllMocks();
});

describe('social hooks', () => {
  it('SOC-R1: 리액션은 대상 키로 읽고, 내가 누군지 모르면 읽지 않는다', async () => {
    useReactions(target, 'me');
    expect(lastQuery().queryKey).toEqual(socialKeys.reactions(target));
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(fetchReactions).toHaveBeenCalledWith(mockClient, target, 'me');
    useReactions(target, null);
    expect(lastQuery().enabled).toBe(false);
  });

  it('SOC-R1: 토글은 캐시를 낙관적으로 바꾸고 서버를 부른 뒤 무효화한다', async () => {
    const key = JSON.stringify(socialKeys.reactions(target));
    mockCache.set(key, summarizeReactions([], 'me'));
    useToggleReaction(target);
    const r = await lastMutation().mutationFn('heart' as never);
    expect(r).toEqual({ ok: true });
    expect(toggleReaction).toHaveBeenCalledWith(mockClient, target, 'heart');
    expect((mockCache.get(key) as { kind: string; mine: boolean }[]).find((x) => x.kind === 'heart')?.mine).toBe(true);
    expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: socialKeys.reactions(target) });
  });

  it('SOC-R1: 토글이 실패하면 캐시를 되돌리고 문구를 돌려준다', async () => {
    const key = JSON.stringify(socialKeys.reactions(target));
    mockCache.set(key, summarizeReactions([], 'me'));
    (toggleReaction as jest.Mock).mockRejectedValueOnce(new Error('not_member'));
    useToggleReaction(target);
    const r = await lastMutation().mutationFn('heart' as never);
    expect(r).toEqual({ ok: false, message: '그룹 멤버만 남길 수 있어요' });
    expect((mockCache.get(key) as { kind: string; mine: boolean }[]).find((x) => x.kind === 'heart')?.mine).toBe(false);
    expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: socialKeys.reactions(target) });
  });

  it('SOC-R1: 토글은 대상별 scope로 직렬화하고 낙관적 갱신 전에 읽기를 취소한다', async () => {
    mockCache.set(JSON.stringify(socialKeys.reactions(target)), summarizeReactions([], 'me'));
    useToggleReaction(target);
    expect((lastMutation() as { scope?: unknown }).scope).toEqual({ id: targetKey(target) });
    await lastMutation().mutationFn('heart' as never);
    expect(mockQueryClient.cancelQueries).toHaveBeenCalledWith({ queryKey: socialKeys.reactions(target) });
  });

  it('SOC-R2: 댓글은 대상 키로 읽는다', async () => {
    useComments(target, true);
    expect(lastQuery().queryKey).toEqual(socialKeys.comments(target));
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(fetchComments).toHaveBeenCalledWith(mockClient, target);
    useComments(target, false);
    expect(lastQuery().enabled).toBe(false);
  });

  it('SOC-R2: 댓글 쓰기는 클라이언트 id로 보내고 성공하면 목록을 다시 읽는다', async () => {
    useAddComment(target);
    await lastMutation().mutationFn({ id: 'id1', body: '안녕' } as never);
    expect(addComment).toHaveBeenCalledWith(mockClient, target, 'id1', '안녕');
    await lastMutation().onSuccess?.();
    expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: socialKeys.comments(target) });
  });

  it('SOC-R2: 댓글 삭제는 id로 지우고 성공하면 목록을 다시 읽는다', async () => {
    useDeleteComment(target);
    await lastMutation().mutationFn('c9' as never);
    expect(deleteComment).toHaveBeenCalledWith(mockClient, 'c9');
    await lastMutation().onSuccess?.();
    expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: socialKeys.comments(target) });
  });

  it('SOC-R4: 현재 멤버 여부는 챌린지·사용자 키로 읽고, 사용자를 모르면 읽지 않는다', async () => {
    useIsMember('c1', 'me');
    expect(lastQuery().queryKey).toEqual(['social', 'member', 'c1', 'me']);
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(fetchIsMember).toHaveBeenCalledWith(mockClient, 'c1', 'me');
    useIsMember('c1', null);
    expect(lastQuery().enabled).toBe(false);
  });

  it('SOC-R1: 메시지 리액션·댓글 수는 id 묶음 한 번으로 읽고, 화면에 포커스가 있을 때만 읽는다', async () => {
    useMessageSocial(['b', 'a', 'b'], 'me', true);
    const o = lastQuery() as QueryOptions;
    expect(o.queryKey).toEqual(socialKeys.messageBatch(['a', 'b']));
    expect(o.enabled).toBe(true);
    await o.queryFn();
    expect(fetchMessageSocial).toHaveBeenCalledWith(mockClient, ['a', 'b'], 'me');
    useMessageSocial(['a'], 'me', false);
    expect(lastQuery().enabled).toBe(false);
    useMessageSocial([], 'me', true);
    expect(lastQuery().enabled).toBe(false);
    useMessageSocial(['a'], null, true);
    expect(lastQuery().enabled).toBe(false);
  });

  it('SOC-R1: 메시지 리액션 토글은 메시지별 scope로 직렬화한다', () => {
    useToggleMessageReaction(socialKeys.messageBatch(['m1']), 'm1', 'me');
    expect((lastMutation() as { scope?: unknown }).scope).toEqual({ id: 'message:m1' });
  });

  it('SOC-R2: 메시지 댓글을 쓰거나 지우면 메시지 묶음(댓글 수)도 다시 읽는다', async () => {
    const msg: SocialTarget = { type: 'message', messageId: 'm1' };
    useAddComment(msg);
    await lastMutation().onSuccess?.();
    expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: socialKeys.messageBatchAll });
    mockQueryClient.invalidateQueries.mockClear();
    useDeleteComment(msg);
    await lastMutation().onSuccess?.();
    expect(mockQueryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: socialKeys.messageBatchAll });
  });

  it('SOC-R2: 하루 영상 댓글은 메시지 묶음을 건드리지 않는다', async () => {
    useAddComment(target);
    await lastMutation().onSuccess?.();
    expect(mockQueryClient.invalidateQueries).not.toHaveBeenCalledWith({ queryKey: socialKeys.messageBatchAll });
  });
});

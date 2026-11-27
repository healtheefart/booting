import type { SupabaseClient } from '@supabase/supabase-js';

import { addComment, deleteComment, fetchComments, fetchIsMember, fetchReactions, toggleReaction } from './queries';
import type { SocialTarget } from './target';

const target: SocialTarget = { type: 'day_reel', userId: 'u1', challengeId: 'c1', dayKey: '2026-11-25' };

type Result = { data: unknown; error: { message: string } | null };

function fake(results: Record<string, Result | Result[]>) {
  const calls: string[] = [];
  const next = (key: string): Result => {
    const r = results[key] ?? { data: null, error: null };
    return Array.isArray(r) ? r.shift()! : r;
  };
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push(`rpc.${name}(${JSON.stringify(args)})`);
      return next(`rpc.${name}`);
    },
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      const chain =
        (op: string) =>
        (...a: unknown[]) => {
          calls.push(`${table}.${op}(${a.map((x) => JSON.stringify(x)).join(',')})`);
          return q;
        };
      for (const op of ['select', 'match', 'is', 'eq', 'in', 'order']) q[op] = chain(op);
      q.maybeSingle = async () => next(`${table}.maybeSingle`);
      q.then = (res: (v: Result) => unknown) => Promise.resolve(next(table)).then(res);
      return q;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('fetchReactions', () => {
  it('SOC-R1: 대상 조건으로 읽어 6종 요약으로 만든다', async () => {
    const { client, calls } = fake({
      reactions: {
        data: [
          { kind: 'heart', user_id: 'me' },
          { kind: 'heart', user_id: 'x' },
          { kind: 'fire', user_id: 'x' },
        ],
        error: null,
      },
    });
    const r = await fetchReactions(client, target, 'me');
    expect(calls).toContain(
      'reactions.match({"target_type":"day_reel","reel_user_id":"u1","reel_challenge_id":"c1","reel_day_key":"2026-11-25"})',
    );
    expect(r).toHaveLength(6);
    expect(r.find((x) => x.kind === 'heart')).toMatchObject({ count: 2, mine: true });
    expect(r.find((x) => x.kind === 'fire')).toMatchObject({ count: 1, mine: false });
  });
  it('SOC-R1: 읽기 오류는 던진다', async () => {
    const { client } = fake({ reactions: { data: null, error: { message: 'boom' } } });
    await expect(fetchReactions(client, target, 'me')).rejects.toThrow('boom');
  });
});

describe('toggleReaction', () => {
  it('SOC-R1: toggle_reaction을 대상 인자와 종류로 부른다', async () => {
    const { client, calls } = fake({ 'rpc.toggle_reaction': { data: true, error: null } });
    await toggleReaction(client, target, 'heart');
    expect(calls).toEqual([
      'rpc.toggle_reaction({"p_target_type":"day_reel","p_target_id":null,"p_reel_user_id":"u1","p_reel_challenge_id":"c1","p_reel_day_key":"2026-11-25","p_kind":"heart"})',
    ]);
  });
  it('SOC-R4: 서버 오류는 메시지(코드)를 담아 던진다', async () => {
    const { client } = fake({ 'rpc.toggle_reaction': { data: null, error: { message: 'not_member' } } });
    await expect(toggleReaction(client, target, 'heart')).rejects.toThrow('not_member');
  });
});

describe('fetchComments', () => {
  const row = (id: string, user: string | null, deleted = false) => ({
    id,
    user_id: user,
    author_deleted: deleted,
    body: `본문${id}`,
    created_at: '2026-11-25T01:00:00Z',
  });
  it('SOC-R2: 지우지 않은 댓글을 시각순으로 읽고 작성자 이름을 붙인다', async () => {
    const { client, calls } = fake({
      comments: { data: [row('a', 'u1'), row('b', 'u2'), row('c', null, true)], error: null },
      public_profiles: {
        data: [
          { id: 'u1', nickname: '하늘' },
          { id: 'u2', nickname: null },
        ],
        error: null,
      },
    });
    const r = await fetchComments(client, target);
    expect(calls).toContain('comments.is("deleted_at",null)');
    expect(calls).toContain('comments.order("created_at",{"ascending":true})');
    expect(calls).toContain('public_profiles.in("id",["u1","u2"])');
    expect(r.map((c) => [c.id, c.userId, c.authorDeleted, c.nickname, c.body])).toEqual([
      ['a', 'u1', false, '하늘', '본문a'],
      ['b', 'u2', false, null, '본문b'],
      ['c', null, true, null, '본문c'],
    ]);
  });
  it('SOC-R2: 댓글이 없으면 프로필을 읽지 않는다', async () => {
    const { client, calls } = fake({ comments: { data: [], error: null } });
    expect(await fetchComments(client, target)).toEqual([]);
    expect(calls.some((c) => c.startsWith('public_profiles'))).toBe(false);
  });
  it('SOC-R2: 작성자가 모두 없으면 프로필을 읽지 않는다', async () => {
    const { client, calls } = fake({ comments: { data: [row('c', null, true)], error: null } });
    await fetchComments(client, target);
    expect(calls.some((c) => c.startsWith('public_profiles'))).toBe(false);
  });
  it('SOC-R2: 읽기 오류는 던진다', async () => {
    const a = fake({ comments: { data: null, error: { message: 'x1' } } });
    await expect(fetchComments(a.client, target)).rejects.toThrow('x1');
    const b = fake({
      comments: { data: [row('a', 'u1')], error: null },
      public_profiles: { data: null, error: { message: 'x2' } },
    });
    await expect(fetchComments(b.client, target)).rejects.toThrow('x2');
  });
});

describe('addComment / deleteComment', () => {
  it('SOC-R2: 클라이언트 id와 본문(앞뒤 공백 제거)으로 add_comment를 부른다', async () => {
    const { client, calls } = fake({ 'rpc.add_comment': { data: 'id1', error: null } });
    await addComment(client, target, 'id1', '  안녕  ');
    expect(calls).toEqual([
      'rpc.add_comment({"p_id":"id1","p_target_type":"day_reel","p_target_id":null,"p_reel_user_id":"u1","p_reel_challenge_id":"c1","p_reel_day_key":"2026-11-25","p_body":"안녕"})',
    ]);
  });
  it('SOC-R2: add_comment 오류는 던진다', async () => {
    const { client } = fake({ 'rpc.add_comment': { data: null, error: { message: 'invalid_comment' } } });
    await expect(addComment(client, target, 'id1', 'x')).rejects.toThrow('invalid_comment');
  });
  it('SOC-R2: delete_comment를 id로 부르고 오류는 던진다', async () => {
    const ok = fake({});
    await deleteComment(ok.client, 'c9');
    expect(ok.calls).toEqual(['rpc.delete_comment({"p_id":"c9"})']);
    const bad = fake({ 'rpc.delete_comment': { data: null, error: { message: 'not_author' } } });
    await expect(deleteComment(bad.client, 'c9')).rejects.toThrow('not_author');
  });
});

describe('fetchIsMember', () => {
  it('SOC-R4: 챌린지의 그룹에서 내 행이 left_at null이면 true', async () => {
    const { client, calls } = fake({
      'challenges.maybeSingle': { data: { group_id: 'g1' }, error: null },
      'group_members.maybeSingle': { data: { left_at: null }, error: null },
    });
    expect(await fetchIsMember(client, 'c1', 'me')).toBe(true);
    expect(calls).toContain('challenges.eq("id","c1")');
    expect(calls).toContain('group_members.eq("group_id","g1")');
    expect(calls).toContain('group_members.eq("user_id","me")');
  });
  it('SOC-R4: 나간 멤버면 false', async () => {
    const { client } = fake({
      'challenges.maybeSingle': { data: { group_id: 'g1' }, error: null },
      'group_members.maybeSingle': { data: { left_at: '2026-11-20T00:00:00Z' }, error: null },
    });
    expect(await fetchIsMember(client, 'c1', 'me')).toBe(false);
  });
  it('SOC-R4: 챌린지를 읽을 수 없으면(RLS) false, 멤버 행이 없어도 false', async () => {
    const a = fake({ 'challenges.maybeSingle': { data: null, error: null } });
    expect(await fetchIsMember(a.client, 'c1', 'me')).toBe(false);
    const b = fake({
      'challenges.maybeSingle': { data: { group_id: 'g1' }, error: null },
      'group_members.maybeSingle': { data: null, error: null },
    });
    expect(await fetchIsMember(b.client, 'c1', 'me')).toBe(false);
  });
  it('SOC-R4: 조회 오류는 던진다', async () => {
    const a = fake({ 'challenges.maybeSingle': { data: null, error: { message: 'e1' } } });
    await expect(fetchIsMember(a.client, 'c1', 'me')).rejects.toThrow('e1');
    const b = fake({
      'challenges.maybeSingle': { data: { group_id: 'g1' }, error: null },
      'group_members.maybeSingle': { data: null, error: { message: 'e2' } },
    });
    await expect(fetchIsMember(b.client, 'c1', 'me')).rejects.toThrow('e2');
  });
});

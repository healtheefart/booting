import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchIsMember, fetchReactions, toggleReaction } from './queries';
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

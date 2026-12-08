import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError, errorMessage } from './errors';
import {
  acceptInvite,
  createGroup,
  createInvite,
  fetchGroup,
  fetchGroupChallenges,
  fetchGroupMembers,
  fetchMyGroups,
  kickMember,
  leaveGroup,
  previewInvite,
  renameGroup,
  transferOwner,
  unbanMember,
  deleteGroup,
  fetchGroupBans,
} from './queries';

const GID = '11111111-1111-4111-8111-111111111111';

type Result = { data: unknown; error: { message: string } | null };

// select 체인 가짜: 어떤 메서드를 불러도 자기 자신을 돌려주고, await하면 결과를 준다.
function chain(result: Result, calls: string[]) {
  const proxy: Record<string, unknown> = {};
  const handler =
    (name: string) =>
    (...a: unknown[]) => {
      calls.push(`${name}(${a.map(String).join(',')})`);
      return proxy;
    };
  for (const n of ['select', 'eq', 'in', 'order']) proxy[n] = handler(n);
  proxy.maybeSingle = async () => result;
  proxy.then = (res: (v: Result) => unknown) => Promise.resolve(result).then(res);
  return proxy;
}

function fakeClient(tables: Record<string, Result>, rpc: Record<string, Result> = {}) {
  const calls: string[] = [];
  const client = {
    from: (t: string) => {
      calls.push(`from(${t})`);
      return chain(tables[t] as Result, calls);
    },
    rpc: jest.fn(async (n: string, a: unknown) => {
      calls.push(`rpc(${n},${JSON.stringify(a)})`);
      return rpc[n] as Result;
    }),
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('queries', () => {
  it('GRP-R2: 내 그룹 목록을 읽는다', async () => {
    const { client, calls } = fakeClient({
      groups: { data: [{ id: GID, kind: 'group', name: '가족', created_at: 'x' }], error: null },
    });
    await expect(fetchMyGroups(client)).resolves.toEqual([{ id: GID, kind: 'group', name: '가족', created_at: 'x' }]);
    expect(calls).toContain('from(groups)');
    expect(calls).toContain('select(id, kind, name, created_at)');
  });

  it('GRP-R24: 1대1 방(kind direct)은 이름이 null이어도 읽는다', async () => {
    const { client } = fakeClient({
      groups: { data: [{ id: GID, kind: 'direct', name: null, created_at: 'x' }], error: null },
    });
    await expect(fetchMyGroups(client)).resolves.toEqual([{ id: GID, kind: 'direct', name: null, created_at: 'x' }]);
  });

  it('GRP-R2: 읽기 오류는 던진다', async () => {
    const { client } = fakeClient({ groups: { data: null, error: { message: 'boom' } } });
    await expect(fetchMyGroups(client)).rejects.toBeDefined();
  });

  it('GRP-R3: 멤버가 아니면 그룹은 null', async () => {
    const { client } = fakeClient({ groups: { data: null, error: null } });
    await expect(fetchGroup(client, GID)).resolves.toBeNull();
    const ok = fakeClient({ groups: { data: { id: GID, kind: 'group', name: '가족', created_at: 'x' }, error: null } });
    await expect(fetchGroup(ok.client, GID)).resolves.toEqual({
      id: GID,
      kind: 'group',
      name: '가족',
      created_at: 'x',
    });
  });

  it('GRP-R3: 그룹 읽기 오류는 던진다', async () => {
    const { client } = fakeClient({ groups: { data: null, error: { message: 'boom' } } });
    await expect(fetchGroup(client, GID)).rejects.toBeDefined();
  });

  it('GRP-R9: 멤버와 닉네임을 합쳐서 돌려준다', async () => {
    const { client, calls } = fakeClient({
      group_members: {
        data: [{ user_id: 'a', role: 'owner', joined_at: 't', left_at: null }],
        error: null,
      },
      public_profiles: { data: [{ id: 'a', nickname: '엄마', avatar_url: null }], error: null },
    });
    await expect(fetchGroupMembers(client, GID)).resolves.toEqual([
      { user_id: 'a', role: 'owner', nickname: '엄마', avatar_url: null, left_at: null },
    ]);
    expect(calls).toContain('in(id,a)');
  });

  it('GRP-R9: 멤버가 없으면 프로필을 묻지 않는다', async () => {
    const { client, calls } = fakeClient({ group_members: { data: [], error: null } });
    await expect(fetchGroupMembers(client, GID)).resolves.toEqual([]);
    expect(calls).not.toContain('from(public_profiles)');
  });

  it('GRP-R9: 멤버·프로필 읽기 오류는 던진다', async () => {
    const a = fakeClient({ group_members: { data: null, error: { message: 'boom' } } });
    await expect(fetchGroupMembers(a.client, GID)).rejects.toBeDefined();
    const b = fakeClient({
      group_members: { data: [{ user_id: 'a', role: 'member', joined_at: 't', left_at: null }], error: null },
      public_profiles: { data: null, error: { message: 'boom' } },
    });
    await expect(fetchGroupMembers(b.client, GID)).rejects.toBeDefined();
  });

  it('GRP-R3: 그룹 챌린지 목록을 읽는다', async () => {
    const row = {
      id: GID,
      title: '운동',
      icon: '🏃',
      type: 'proof',
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    };
    const { client } = fakeClient({ challenges: { data: [row], error: null } });
    await expect(fetchGroupChallenges(client, GID)).resolves.toEqual([row]);
    const bad = fakeClient({ challenges: { data: null, error: { message: 'boom' } } });
    await expect(fetchGroupChallenges(bad.client, GID)).rejects.toBeDefined();
  });

  it('GRP-R1: 그룹 만들기 RPC는 새 그룹 id를 돌려준다', async () => {
    const { client, calls } = fakeClient({}, { create_group: { data: GID, error: null } });
    await expect(createGroup(client, '가족')).resolves.toBe(GID);
    expect(calls).toContain('rpc(create_group,{"p_name":"가족"})');
  });

  it('GRP-R4: 초대 만들기 RPC는 코드를 돌려준다', async () => {
    const { client } = fakeClient({}, { create_invite: { data: 'abcDEF123456', error: null } });
    await expect(createInvite(client, GID)).resolves.toBe('abcDEF123456');
  });

  it('GRP-R6: 미리보기는 행이 없으면 null', async () => {
    const { client } = fakeClient({}, { preview_invite: { data: [], error: null } });
    await expect(previewInvite(client, 'abc')).resolves.toBeNull();
  });

  it('GRP-R6: 수락 RPC는 그룹 id를 돌려준다', async () => {
    const { client } = fakeClient({}, { accept_invite: { data: GID, error: null } });
    await expect(acceptInvite(client, 'abc')).resolves.toBe(GID);
  });

  it('GRP-R10: 나가기 RPC', async () => {
    const { client, calls } = fakeClient({}, { leave_group: { data: null, error: null } });
    await expect(leaveGroup(client, GID)).resolves.toBeUndefined();
    expect(calls).toContain(`rpc(leave_group,{"p_group_id":"${GID}"})`);
  });

  it('GRP-R7: RPC 오류 코드는 RpcError로 던지고 한국어 문구가 된다', async () => {
    const { client } = fakeClient({}, { accept_invite: { data: null, error: { message: 'invite_expired' } } });
    const err = await acceptInvite(client, 'abc').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RpcError);
    expect(errorMessage(err)).toBe('만료된 초대예요. 새 링크를 요청해 주세요');
  });

  it('GRP-R7: RpcError가 아닌 오류는 다시 시도 안내', () => {
    expect(errorMessage(new Error('network'))).toBe('잠시 뒤에 다시 해 주세요.');
    expect(errorMessage('x')).toBe('잠시 뒤에 다시 해 주세요.');
  });
});

describe('그룹 관리 queries', () => {
  const U = '22222222-2222-4222-8222-222222222222';

  it('GRP-R12~R15, R20: 관리 RPC에 맞는 인자를 넘긴다', async () => {
    const ok = { data: null, error: null };
    const { client, calls } = fakeClient(
      {},
      { rename_group: ok, kick_member: ok, transfer_owner: ok, delete_group: ok, unban_member: ok },
    );
    await renameGroup(client, GID, '새 이름');
    await kickMember(client, GID, U);
    await transferOwner(client, GID, U);
    await deleteGroup(client, GID);
    await unbanMember(client, GID, U);
    expect(calls).toEqual([
      `rpc(rename_group,{"p_group_id":"${GID}","p_name":"새 이름"})`,
      `rpc(kick_member,{"p_group_id":"${GID}","p_user_id":"${U}"})`,
      `rpc(transfer_owner,{"p_group_id":"${GID}","p_new_owner":"${U}"})`,
      `rpc(delete_group,{"p_group_id":"${GID}"})`,
      `rpc(unban_member,{"p_group_id":"${GID}","p_user_id":"${U}"})`,
    ]);
  });

  it('GRP-R12: not_owner 오류는 RpcError로 던진다', async () => {
    const { client } = fakeClient({}, { rename_group: { data: null, error: { message: 'not_owner' } } });
    await expect(renameGroup(client, GID, 'x')).rejects.toEqual(new RpcError('not_owner'));
  });

  it('GRP-R20: 내보낸 멤버 목록을 읽는다', async () => {
    const row = { user_id: U, nickname: '철수', avatar_url: null, banned_at: 't' };
    const { client } = fakeClient({}, { list_group_bans: { data: [row], error: null } });
    await expect(fetchGroupBans(client, GID)).resolves.toEqual([row]);
  });
});

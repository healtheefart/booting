import type { SupabaseClient } from '@supabase/supabase-js';

import { RpcError } from '@/src/features/groups';

import {
  ensureDirectRoom,
  fetchDirectRooms,
  fetchMutedRoomIds,
  fetchPartnerProfile,
  findDirectRoom,
  setDirectRoomName,
} from './queries';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Result = { data: unknown; error: { message: string; code?: string } | null };

// 체인 가짜: 어떤 메서드를 불러도 자기 자신을 돌려주고 await하면 표마다 정한 결과를 준다.
function fakeClient(tables: Record<string, Result>, rpc: Record<string, Result> = {}) {
  const calls: string[] = [];
  const chain = (result: Result) => {
    const proxy: Record<string, unknown> = {};
    for (const n of ['select', 'eq', 'in', 'is', 'order']) {
      proxy[n] = (...a: unknown[]) => {
        calls.push(`${n}(${a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(',')})`);
        return proxy;
      };
    }
    proxy.then = (res: (v: Result) => unknown) => Promise.resolve(result).then(res);
    return proxy;
  };
  const client = {
    from: (t: string) => {
      calls.push(`from(${t})`);
      return chain(tables[t] as Result);
    },
    rpc: async (n: string, a: unknown) => {
      calls.push(`rpc(${n},${JSON.stringify(a)})`);
      return rpc[n] as Result;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const ME = 'u1';
const boom = { message: 'boom' };

describe('direct queries', () => {
  it('GRP-R21: find_direct_room은 열린 방 id 또는 null(만들지 않는다)', async () => {
    const found = fakeClient({}, { find_direct_room: { data: 'd1', error: null } });
    await expect(findDirectRoom(found.client, 'u2')).resolves.toBe('d1');
    expect(found.calls).toEqual(['rpc(find_direct_room,{"p_other":"u2"})']);
    const none = fakeClient({}, { find_direct_room: { data: null, error: null } });
    await expect(findDirectRoom(none.client, 'u2')).resolves.toBeNull();
    const bad = fakeClient({}, { find_direct_room: { data: null, error: { message: 'not_authenticated' } } });
    await expect(findDirectRoom(bad.client, 'u2')).rejects.toEqual(new RpcError('not_authenticated'));
  });

  it('GRP-R21: ensure_direct_room은 방 id를 돌려주고, 거절은 오류 코드로 던진다', async () => {
    const ok = fakeClient({}, { ensure_direct_room: { data: 'd1', error: null } });
    await expect(ensureDirectRoom(ok.client, 'u2')).resolves.toBe('d1');
    expect(ok.calls).toEqual(['rpc(ensure_direct_room,{"p_other":"u2"})']);
    const bad = fakeClient({}, { ensure_direct_room: { data: null, error: { message: 'direct_blocked' } } });
    await expect(ensureDirectRoom(bad.client, 'u2')).rejects.toEqual(new RpcError('direct_blocked'));
  });

  it('GRP-R24: 1대1 방의 상대·나감·탈퇴·닫힘을 읽는다', async () => {
    const { client, calls } = fakeClient({
      direct_rooms: {
        data: [
          { group_id: 'd1', user_low: ME, user_high: 'u2', closed_at: null },
          { group_id: 'd2', user_low: 'u0', user_high: ME, closed_at: '2026-12-01T00:00:00Z' },
          { group_id: 'd3', user_low: null, user_high: ME, closed_at: '2026-12-01T00:00:00Z' },
        ],
        error: null,
      },
      public_profiles: {
        data: [
          { id: 'u2', nickname: '엄마', avatar_url: 'u2/a.jpg' },
          { id: 'u0', nickname: null, avatar_url: null },
        ],
        error: null,
      },
      direct_room_names: { data: [{ group_id: 'd1', name: '우리 엄마' }], error: null },
    });
    await expect(fetchDirectRooms(client, ME, ['d1', 'd2', 'd3', 'd4'])).resolves.toEqual({
      d1: {
        partnerId: 'u2',
        nickname: '엄마',
        avatar_url: 'u2/a.jpg',
        left: false,
        deleted: false,
        closed: false,
        myName: '우리 엄마',
      },
      d2: { partnerId: 'u0', nickname: null, avatar_url: null, left: true, deleted: false, closed: true, myName: null },
      d3: { partnerId: null, nickname: null, avatar_url: null, left: true, deleted: true, closed: true, myName: null },
      // 방 행이 없는 1대1 방은 닫힌 것으로 본다(DB is_closed_direct_room과 같다)
      d4: { partnerId: null, nickname: null, avatar_url: null, left: true, deleted: true, closed: true, myName: null },
    });
    // GRP-R22: 내 방 이름은 내 행만 읽는다
    expect(calls).toContain(`eq(user_id,${ME})`);
    expect(calls).toContain('in(group_id,["d1","d2","d3","d4"])');
    expect(calls).toContain('in(id,["u2","u0"])');
  });

  it('1대1 방이 없으면 읽지 않고, 상대가 모두 탈퇴했으면 프로필을 읽지 않는다', async () => {
    const empty = fakeClient({});
    await expect(fetchDirectRooms(empty.client, ME, [])).resolves.toEqual({});
    expect(empty.calls).toEqual([]);
    const gone = fakeClient({
      direct_rooms: { data: [{ group_id: 'd3', user_low: null, user_high: ME, closed_at: 'x' }], error: null },
      direct_room_names: { data: [], error: null },
    });
    await fetchDirectRooms(gone.client, ME, ['d3']);
    expect(gone.calls).not.toContain('from(public_profiles)');
  });

  it('읽기 오류는 던진다', async () => {
    const bad = fakeClient({ direct_rooms: { data: null, error: boom } });
    await expect(fetchDirectRooms(bad.client, ME, ['d1'])).rejects.toBe(boom);
    const badProfile = fakeClient({
      direct_rooms: { data: [{ group_id: 'd1', user_low: ME, user_high: 'u2', closed_at: null }], error: null },
      public_profiles: { data: null, error: boom },
    });
    await expect(fetchDirectRooms(badProfile.client, ME, ['d1'])).rejects.toBe(boom);
    const badNames = fakeClient({
      direct_rooms: { data: [], error: null },
      direct_room_names: { data: null, error: boom },
    });
    await expect(fetchDirectRooms(badNames.client, ME, ['d1'])).rejects.toBe(boom);
  });

  it('GRP-R22: set_direct_room_name으로 방 이름을 정하고 지운다. 거절은 오류 코드로 던진다', async () => {
    const ok = fakeClient({}, { set_direct_room_name: { data: null, error: null } });
    await setDirectRoomName(ok.client, 'd1', '우리 엄마');
    await setDirectRoomName(ok.client, 'd1', null);
    expect(ok.calls).toEqual([
      'rpc(set_direct_room_name,{"p_group_id":"d1","p_name":"우리 엄마"})',
      'rpc(set_direct_room_name,{"p_group_id":"d1","p_name":null})',
    ]);
    const bad = fakeClient({}, { set_direct_room_name: { data: null, error: { message: 'invalid_room_name' } } });
    await expect(setDirectRoomName(bad.client, 'd1', 'x')).rejects.toEqual(new RpcError('invalid_room_name'));
  });

  it('CHAT-R17: 상대만 채팅 알림을 끈 1대1 방에는 "알림 꺼짐"이 보이지 않는다', async () => {
    // 내 멤버 행만 읽는다: 상대 행의 chat_muted는 결과에 들어올 수 없다
    const { client, calls } = fakeClient({ group_members: { data: [{ group_id: 'g1' }], error: null } });
    await expect(fetchMutedRoomIds(client, ME)).resolves.toEqual(['g1']);
    expect(calls).toEqual(['from(group_members)', 'select(group_id)', `eq(user_id,${ME})`, 'eq(chat_muted,true)']);
    const bad = fakeClient({ group_members: { data: null, error: boom } });
    await expect(fetchMutedRoomIds(bad.client, ME)).rejects.toBe(boom);
  });
  it('GRP-R21: 빈 1대1 방의 상대 이름은 public_profiles에서 읽고, 보이지 않으면 null', async () => {
    const { client, calls } = fakeClient({
      public_profiles: { data: [{ id: 'u2', nickname: '엄마', avatar_url: 'u2/a.jpg' }], error: null },
    });
    await expect(fetchPartnerProfile(client, 'u2')).resolves.toEqual({ nickname: '엄마', avatar_url: 'u2/a.jpg' });
    expect(calls).toEqual(['from(public_profiles)', 'select(id, nickname, avatar_url)', 'eq(id,u2)']);
    const none = fakeClient({ public_profiles: { data: [], error: null } });
    await expect(fetchPartnerProfile(none.client, 'u2')).resolves.toBeNull();
    const bad = fakeClient({ public_profiles: { data: null, error: boom } });
    await expect(fetchPartnerProfile(bad.client, 'u2')).rejects.toBe(boom);
  });
});

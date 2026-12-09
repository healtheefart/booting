import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { RpcError } from '@/src/features/groups';

// 1대1 방 읽기·쓰기(GRP-R21~R24, CHAT-R17). 권한·거절은 RPC·RLS가 판정한다(core-beliefs 7). 오류는 던진다.

async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new RpcError(error.message);
  return data;
}

/** 나와 상대의 열린 1대1 방 id. 없으면 null(만들지 않는다) */
export async function findDirectRoom(client: SupabaseClient, otherId: string): Promise<string | null> {
  const id = z
    .string()
    .nullable()
    .parse(await rpc(client, 'find_direct_room', { p_other: otherId }));
  return id;
}

/** 열린 1대1 방이 있으면 그 id, 없으면 만든다. 거절: direct_blocked, direct_not_shared_group */
export async function ensureDirectRoom(client: SupabaseClient, otherId: string): Promise<string> {
  return z.string().parse(await rpc(client, 'ensure_direct_room', { p_other: otherId }));
}

export type DirectRoomInfo = {
  /** 상대 id. 탈퇴했으면 null */
  partnerId: string | null;
  nickname: string | null;
  avatar_url: string | null;
  /** 상대가 나갔거나 탈퇴함 */
  left: boolean;
  deleted: boolean;
  /** 더 보낼 수 없는 방(GRP-R23) */
  closed: boolean;
  /** 내가 정한 방 이름(GRP-R22). 본인 행만 읽힌다. 없으면 null */
  myName: string | null;
};

const roomRowsSchema = z.array(
  z.object({
    group_id: z.string(),
    user_low: z.string().nullable(),
    user_high: z.string().nullable(),
    closed_at: z.string().nullable(),
  }),
);
const profileRowsSchema = z.array(
  z.object({ id: z.string(), nickname: z.string().nullable(), avatar_url: z.string().nullable() }),
);

const nameRowsSchema = z.array(z.object({ group_id: z.string(), name: z.string() }));

const GONE: DirectRoomInfo = {
  partnerId: null,
  nickname: null,
  avatar_url: null,
  left: true,
  deleted: true,
  closed: true,
  myName: null,
};

/**
 * 1대1 방 id들 → 상대·닫힘 정보. direct_rooms는 그 방의 현재 멤버만 읽는다(RLS).
 * 상대 칸이 null이면 탈퇴, 방이 닫혔고 상대가 있으면 나감. 방 행이 없으면 닫힌 것으로 본다(DB와 같은 기준).
 * 내 방 이름(direct_room_names)은 본인 행만 읽힌다(RLS). user_id로 한 번 더 거른다.
 */
export async function fetchDirectRooms(
  client: SupabaseClient,
  myId: string,
  groupIds: readonly string[],
): Promise<Record<string, DirectRoomInfo>> {
  if (groupIds.length === 0) return {};
  const rooms = await client
    .from('direct_rooms')
    .select('group_id, user_low, user_high, closed_at')
    .in('group_id', [...groupIds]);
  if (rooms.error) throw rooms.error;
  const rows = roomRowsSchema.parse(rooms.data);
  const partnerOf = (r: (typeof rows)[number]) => (r.user_low === myId ? r.user_high : r.user_low);
  const partnerIds = [...new Set(rows.map(partnerOf).filter((id): id is string => id !== null))];
  const profiles = new Map<string, z.infer<typeof profileRowsSchema>[number]>();
  if (partnerIds.length > 0) {
    const res = await client.from('public_profiles').select('id, nickname, avatar_url').in('id', partnerIds);
    if (res.error) throw res.error;
    for (const p of profileRowsSchema.parse(res.data)) profiles.set(p.id, p);
  }
  const names = await client
    .from('direct_room_names')
    .select('group_id, name')
    .eq('user_id', myId)
    .in('group_id', [...groupIds]);
  if (names.error) throw names.error;
  const myNames = new Map(nameRowsSchema.parse(names.data).map((n) => [n.group_id, n.name]));
  const out: Record<string, DirectRoomInfo> = {};
  for (const id of groupIds) out[id] = { ...GONE, myName: myNames.get(id) ?? null };
  for (const r of rows) {
    const partnerId = partnerOf(r);
    const closed = r.closed_at !== null;
    const profile = partnerId ? profiles.get(partnerId) : undefined;
    out[r.group_id] = {
      partnerId,
      nickname: profile?.nickname ?? null,
      avatar_url: profile?.avatar_url ?? null,
      left: closed,
      deleted: partnerId === null,
      closed,
      myName: myNames.get(r.group_id) ?? null,
    };
  }
  return out;
}

/**
 * 내 1대1 방 이름을 정한다(GRP-R22). 빈 값이나 null이면 지운다(다시 상대 이름).
 * 길이(앞뒤 공백 뺀 1~20자)·열린 방·본인 판정은 RPC가 한다. 거절: invalid_room_name, direct_closed, not_member
 */
export async function setDirectRoomName(client: SupabaseClient, groupId: string, name: string | null): Promise<void> {
  await rpc(client, 'set_direct_room_name', { p_group_id: groupId, p_name: name });
}

/** 빈 1대1 방 화면의 상대 프로필(GRP-R21). public_profiles는 같은 그룹 사람만 보인다(RLS). 보이지 않으면 null */
export async function fetchPartnerProfile(
  client: SupabaseClient,
  otherId: string,
): Promise<{ nickname: string | null; avatar_url: string | null } | null> {
  const { data, error } = await client.from('public_profiles').select('id, nickname, avatar_url').eq('id', otherId);
  if (error) throw error;
  const row = profileRowsSchema.parse(data)[0];
  return row ? { nickname: row.nickname, avatar_url: row.avatar_url } : null;
}

/**
 * 내가 채팅 알림을 끈 방 id(CHAT-R17). 내 멤버 행(user_id = 나)만 읽는다:
 * 1대1 방에서 상대만 끈 경우가 섞이면 안 된다(보안 검토).
 */
export async function fetchMutedRoomIds(client: SupabaseClient, myId: string): Promise<string[]> {
  const { data, error } = await client
    .from('group_members')
    .select('group_id')
    .eq('user_id', myId)
    .eq('chat_muted', true);
  if (error) throw error;
  return z
    .array(z.object({ group_id: z.string() }))
    .parse(data)
    .map((r) => r.group_id);
}

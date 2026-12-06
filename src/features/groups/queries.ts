import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './errors';
import {
  joinMembers,
  parseBanList,
  parseChallengeList,
  parseGroup,
  parseGroupList,
  parseInvitePreview,
  parseMemberRows,
  parseProfileRows,
  type Ban,
  type ChallengeItem,
  type Group,
  type InvitePreview,
  type Member,
} from './parsers';

// 읽기는 RLS가 같은 그룹 멤버만 통과시킨다(GRP-R3). 오류는 던진다.
async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new RpcError(error.message);
  return data;
}

const GROUP_COLUMNS = 'id, kind, name, created_at';

export async function fetchMyGroups(client: SupabaseClient): Promise<Group[]> {
  const { data, error } = await client.from('groups').select(GROUP_COLUMNS).order('created_at');
  if (error) throw error;
  return parseGroupList(data);
}

/** 멤버가 아니거나 지워진 그룹이면 null */
export async function fetchGroup(client: SupabaseClient, id: string): Promise<Group | null> {
  const { data, error } = await client.from('groups').select(GROUP_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data === null ? null : parseGroup(data);
}

export async function fetchGroupMembers(client: SupabaseClient, groupId: string): Promise<Member[]> {
  const rows = await client
    .from('group_members')
    .select('user_id, role, joined_at, left_at')
    .eq('group_id', groupId)
    .order('joined_at');
  if (rows.error) throw rows.error;
  const members = parseMemberRows(rows.data);
  if (members.length === 0) return [];
  const profiles = await client
    .from('public_profiles')
    .select('id, nickname, avatar_url')
    .in(
      'id',
      members.map((m) => m.user_id),
    );
  if (profiles.error) throw profiles.error;
  return joinMembers(members, parseProfileRows(profiles.data));
}

export async function fetchGroupChallenges(client: SupabaseClient, groupId: string): Promise<ChallengeItem[]> {
  const { data, error } = await client
    .from('challenges')
    .select('id, title, icon, type, start_date, end_date')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return parseChallengeList(data);
}

export async function createGroup(client: SupabaseClient, name: string): Promise<string> {
  return String(await rpc(client, 'create_group', { p_name: name }));
}

export async function createInvite(client: SupabaseClient, groupId: string): Promise<string> {
  return String(await rpc(client, 'create_invite', { p_group_id: groupId }));
}

export async function previewInvite(client: SupabaseClient, code: string): Promise<InvitePreview | null> {
  return parseInvitePreview(await rpc(client, 'preview_invite', { p_code: code }));
}

export async function acceptInvite(client: SupabaseClient, code: string): Promise<string> {
  return String(await rpc(client, 'accept_invite', { p_code: code }));
}

export async function leaveGroup(client: SupabaseClient, groupId: string): Promise<void> {
  await rpc(client, 'leave_group', { p_group_id: groupId });
}

export async function renameGroup(client: SupabaseClient, groupId: string, name: string): Promise<void> {
  await rpc(client, 'rename_group', { p_group_id: groupId, p_name: name });
}

export async function kickMember(client: SupabaseClient, groupId: string, userId: string): Promise<void> {
  await rpc(client, 'kick_member', { p_group_id: groupId, p_user_id: userId });
}

export async function transferOwner(client: SupabaseClient, groupId: string, newOwner: string): Promise<void> {
  await rpc(client, 'transfer_owner', { p_group_id: groupId, p_new_owner: newOwner });
}

export async function deleteGroup(client: SupabaseClient, groupId: string): Promise<void> {
  await rpc(client, 'delete_group', { p_group_id: groupId });
}

export async function unbanMember(client: SupabaseClient, groupId: string, userId: string): Promise<void> {
  await rpc(client, 'unban_member', { p_group_id: groupId, p_user_id: userId });
}

/** 내보낸 멤버 목록(owner 전용 RPC) */
export async function fetchGroupBans(client: SupabaseClient, groupId: string): Promise<Ban[]> {
  return parseBanList(await rpc(client, 'list_group_bans', { p_group_id: groupId }));
}

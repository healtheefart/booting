import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/src/lib/supabase';
import { createSignedUrlMap } from '@/src/lib/storage-urls';
import {
  acceptInviteOptions,
  createGroupOptions,
  createInviteOptions,
  deleteGroupOptions,
  kickMemberOptions,
  leaveGroupOptions,
  renameGroupOptions,
  transferOwnerOptions,
  unbanMemberOptions,
} from './mutations';
import { groupKeys } from './queryKeys';
import {
  acceptInvite,
  createGroup,
  createInvite,
  deleteGroup,
  fetchGroup,
  fetchGroupBans,
  fetchGroupChallenges,
  fetchGroupMembers,
  fetchMyGroups,
  kickMember,
  leaveGroup,
  previewInvite,
  renameGroup,
  transferOwner,
  unbanMember,
} from './queries';

// 훅은 연결만 한다. 읽기·쓰기 로직은 queries.ts·mutations.ts, 키는 queryKeys.ts.
export const useMyGroups = () => useQuery({ queryKey: groupKeys.list, queryFn: () => fetchMyGroups(getSupabase()) });

export const useGroup = (id: string) =>
  useQuery({ queryKey: groupKeys.detail(id), queryFn: () => fetchGroup(getSupabase(), id) });

/** 그룹 멤버(나간 사람 포함). id가 아직 없으면(빈 문자열) 읽지 않는다. */
export const useGroupMembers = (id: string) =>
  useQuery({
    queryKey: groupKeys.members(id),
    queryFn: () => fetchGroupMembers(getSupabase(), id),
    enabled: id !== '',
  });

export const useGroupChallenges = (id: string) =>
  useQuery({ queryKey: groupKeys.challenges(id), queryFn: () => fetchGroupChallenges(getSupabase(), id) });

/** 초대 미리보기. 오류 문구는 화면에서 보여 주고 자동으로 다시 시도하지 않는다. */
export const useInvitePreview = (code: string, enabled: boolean) =>
  useQuery({
    queryKey: groupKeys.invitePreview(code),
    queryFn: () => previewInvite(getSupabase(), code),
    enabled,
    retry: false,
  });

export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation(createGroupOptions(qc, (name) => createGroup(getSupabase(), name)));
}

export const useCreateInvite = () =>
  useMutation(createInviteOptions((groupId) => createInvite(getSupabase(), groupId)));

export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation(acceptInviteOptions(qc, (code) => acceptInvite(getSupabase(), code)));
}

export function useLeaveGroup() {
  const qc = useQueryClient();
  return useMutation(leaveGroupOptions(qc, (groupId) => leaveGroup(getSupabase(), groupId)));
}

const AVATAR_URL_STALE_MS = 50 * 60 * 1000; // 서명 URL(3600초)이 끝나기 전에 새로 받는다

/** 아바타 저장 경로들의 서명 URL(비공개 avatars 버킷). 못 받은 경로는 결과에 없고, 화면은 이니셜로 보여 준다. */
export function useAvatarUrls(paths: (string | null)[]) {
  const list = [...new Set(paths.filter((p): p is string => p !== null))].sort();
  return useQuery({
    queryKey: groupKeys.avatars(list),
    queryFn: () => createSignedUrlMap(getSupabase(), 'avatars', list),
    enabled: list.length > 0,
    staleTime: AVATAR_URL_STALE_MS,
    retry: false,
  });
}

export const useGroupBans = (id: string) =>
  useQuery({ queryKey: groupKeys.bans(id), queryFn: () => fetchGroupBans(getSupabase(), id), retry: false });

export function useRenameGroup() {
  const qc = useQueryClient();
  return useMutation(renameGroupOptions(qc, (a) => renameGroup(getSupabase(), a.groupId, a.name)));
}

export function useKickMember() {
  const qc = useQueryClient();
  return useMutation(kickMemberOptions(qc, (a) => kickMember(getSupabase(), a.groupId, a.userId)));
}

export function useTransferOwner() {
  const qc = useQueryClient();
  return useMutation(transferOwnerOptions(qc, (a) => transferOwner(getSupabase(), a.groupId, a.userId)));
}

export function useDeleteGroup() {
  const qc = useQueryClient();
  return useMutation(deleteGroupOptions(qc, (groupId) => deleteGroup(getSupabase(), groupId)));
}

export function useUnbanMember() {
  const qc = useQueryClient();
  return useMutation(unbanMemberOptions(qc, (a) => unbanMember(getSupabase(), a.groupId, a.userId)));
}

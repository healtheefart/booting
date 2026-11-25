import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/src/lib/supabase';
import { acceptInviteOptions, createGroupOptions, createInviteOptions, leaveGroupOptions } from './mutations';
import { groupKeys } from './queryKeys';
import {
  acceptInvite,
  createGroup,
  createInvite,
  fetchGroup,
  fetchGroupChallenges,
  fetchGroupMembers,
  fetchMyGroups,
  leaveGroup,
  previewInvite,
} from './queries';

// 훅은 연결만 한다. 읽기·쓰기 로직은 queries.ts·mutations.ts, 키는 queryKeys.ts.
export const useMyGroups = () => useQuery({ queryKey: groupKeys.list, queryFn: () => fetchMyGroups(getSupabase()) });

export const useGroup = (id: string) =>
  useQuery({ queryKey: groupKeys.detail(id), queryFn: () => fetchGroup(getSupabase(), id) });

export const useGroupMembers = (id: string) =>
  useQuery({ queryKey: groupKeys.members(id), queryFn: () => fetchGroupMembers(getSupabase(), id) });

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

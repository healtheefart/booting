import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import {
  createChallengeOptions,
  customTitleOptions,
  deleteOptions,
  joinOptions,
  leaveOptions,
  updateOptions,
} from './mutations';
import { challengeKeys } from './queryKeys';
import {
  canManageChallenge,
  createChallenge,
  deleteChallenge,
  fetchChallengeDetail,
  joinChallenge,
  leaveChallenge,
  setCustomTitle,
  updateChallenge,
} from './queries';

// 훅은 연결만 한다. 읽기·쓰기 로직은 queries.ts·mutations.ts, 키는 queryKeys.ts.
export const useChallengeDetail = (challengeId: string, userId: string | null) =>
  useQuery({
    queryKey: challengeKeys.detail(challengeId),
    queryFn: () => fetchChallengeDetail(getSupabase(), challengeId, userId ?? ''),
    enabled: userId !== null,
  });

export function useCreateChallenge() {
  const qc = useQueryClient();
  return useMutation(createChallengeOptions(qc, (payload) => createChallenge(getSupabase(), payload)));
}

export function useJoinChallenge() {
  const qc = useQueryClient();
  return useMutation(joinOptions(qc, (id) => joinChallenge(getSupabase(), id)));
}

export function useLeaveChallenge() {
  const qc = useQueryClient();
  return useMutation(leaveOptions(qc, (id) => leaveChallenge(getSupabase(), id)));
}

export function useSetCustomTitle() {
  const qc = useQueryClient();
  return useMutation(customTitleOptions(qc, (id, title) => setCustomTitle(getSupabase(), id, title)));
}

/** 수정 진입 버튼을 보일지(만든 사람·방장) */
export const useCanManageChallenge = (challengeId: string, userId: string | null) =>
  useQuery({
    queryKey: challengeKeys.canManage(challengeId),
    queryFn: () => canManageChallenge(getSupabase(), challengeId),
    enabled: userId !== null,
  });

export function useUpdateChallenge() {
  const qc = useQueryClient();
  return useMutation(updateOptions(qc, (id, patch) => updateChallenge(getSupabase(), id, patch)));
}

export function useDeleteChallenge() {
  const qc = useQueryClient();
  return useMutation(deleteOptions(qc, (id) => deleteChallenge(getSupabase(), id)));
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/src/lib/supabase';
import {
  acknowledgeOptions,
  cancelCareOptions,
  resumeCareOptions,
  sendCareOptions,
  stopCareOptions,
} from './mutations';
import {
  acknowledgeReminder,
  cancelCare,
  fetchCareList,
  fetchCareReminder,
  fetchCareStopped,
  fetchReceiverReachable,
  resumeCareFrom,
  sendCare,
  stopCareFrom,
} from './queries';
import { careKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기·쓰기 로직은 queries.ts·mutations.ts, 키는 queryKeys.ts.
export const useCareList = (groupId: string) =>
  useQuery({ queryKey: careKeys.list(groupId), queryFn: () => fetchCareList(getSupabase(), groupId) });

/** 챙겨주기 한 건. 역할(sent/received)을 내 id로 정하므로 세션이 있을 때만 읽는다. */
export const useCareReminder = (reminderId: string, myId: string | null) =>
  useQuery({
    queryKey: careKeys.detail(reminderId),
    queryFn: () => fetchCareReminder(getSupabase(), reminderId, myId as string),
    enabled: myId !== null,
  });

/** 받은 챙겨주기 상세에서만 켠다(enabled). */
export const useCareStopped = (groupId: string, senderId: string, enabled: boolean) =>
  useQuery({
    queryKey: careKeys.stopped(groupId, senderId),
    queryFn: () => fetchCareStopped(getSupabase(), groupId, senderId),
    enabled,
  });

/** 받는 사람을 고른 뒤에만 읽는다. 안내용이라 실패해도 다시 시도하지 않는다(CARE-R13). */
export const useReceiverReachable = (groupId: string, receiverId: string | null) =>
  useQuery({
    queryKey: careKeys.reachable(groupId, receiverId ?? ''),
    queryFn: () => fetchReceiverReachable(getSupabase(), groupId, receiverId as string),
    enabled: receiverId !== null,
    retry: false,
  });

export function useSendCare(groupId: string) {
  const qc = useQueryClient();
  return useMutation(sendCareOptions(qc, groupId, (input) => sendCare(getSupabase(), groupId, input)));
}

export function useAcknowledge() {
  const qc = useQueryClient();
  return useMutation(acknowledgeOptions(qc, (id) => acknowledgeReminder(getSupabase(), id)));
}

export function useStopCare() {
  const qc = useQueryClient();
  return useMutation(stopCareOptions(qc, (g, s) => stopCareFrom(getSupabase(), g, s)));
}

export function useResumeCare() {
  const qc = useQueryClient();
  return useMutation(resumeCareOptions(qc, (g, s) => resumeCareFrom(getSupabase(), g, s)));
}

export function useCancelCare() {
  const qc = useQueryClient();
  return useMutation(cancelCareOptions(qc, (id) => cancelCare(getSupabase(), id)));
}

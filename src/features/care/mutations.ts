import type { QueryClient } from '@tanstack/react-query';
import type { SendCareResult } from './queries';
import { careKeys } from './queryKeys';
import type { SendCareInput } from './schema';

// 뮤테이션 옵션(순수). 무효화하는 키는 queryKeys.ts 머리 주석과 같다.

export type CareTarget = { groupId: string; reminderId: string };
export type CareSenderTarget = CareTarget & { senderId: string };

async function invalidate(qc: QueryClient, v: CareTarget & { senderId?: string }): Promise<void> {
  await qc.invalidateQueries({ queryKey: careKeys.list(v.groupId) });
  await qc.invalidateQueries({ queryKey: careKeys.detail(v.reminderId) });
  if (v.senderId !== undefined) await qc.invalidateQueries({ queryKey: careKeys.stopped(v.groupId, v.senderId) });
}

/** 보내기(CARE-R1). 그 그룹 목록을 다시 읽는다. */
export function sendCareOptions(
  qc: QueryClient,
  groupId: string,
  send: (input: SendCareInput) => Promise<SendCareResult>,
) {
  return {
    mutationFn: send,
    onSuccess: () => qc.invalidateQueries({ queryKey: careKeys.list(groupId) }),
  };
}

/** 확인(CARE-R4). */
export function acknowledgeOptions(qc: QueryClient, ack: (reminderId: string) => Promise<void>) {
  return {
    mutationFn: (v: CareTarget) => ack(v.reminderId),
    onSuccess: (_d: void, v: CareTarget) => invalidate(qc, v),
  };
}

/**
 * 푸시 "확인" 버튼으로 확인한 뒤(CARE-R4, use-care-notifications). 푸시 data에 그룹 id가 없어
 * acknowledgeOptions처럼 list(groupId)를 고를 수 없으므로 챙겨주기 쿼리를 모두 다시 읽는다.
 */
export function invalidateAfterPushAcknowledge(qc: QueryClient): Promise<void> {
  return qc.invalidateQueries({ queryKey: careKeys.all });
}

/** 보호자 취소(CARE-R18). */
export function cancelCareOptions(qc: QueryClient, cancel: (reminderId: string) => Promise<void>) {
  return {
    mutationFn: (v: CareTarget) => cancel(v.reminderId),
    onSuccess: (_d: void, v: CareTarget) => invalidate(qc, v),
  };
}

/** 그만 받기(CARE-R9). 다시 알리는 중이던 것이 멈추므로 목록·상세도 다시 읽는다. */
export function stopCareOptions(qc: QueryClient, stop: (groupId: string, senderId: string) => Promise<void>) {
  return {
    mutationFn: (v: CareSenderTarget) => stop(v.groupId, v.senderId),
    onSuccess: (_d: void, v: CareSenderTarget) => invalidate(qc, v),
  };
}

/** 다시 받기(CARE-R17). */
export function resumeCareOptions(qc: QueryClient, resume: (groupId: string, senderId: string) => Promise<void>) {
  return {
    mutationFn: (v: CareSenderTarget) => resume(v.groupId, v.senderId),
    onSuccess: (_d: void, v: CareSenderTarget) => invalidate(qc, v),
  };
}

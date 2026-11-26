import type { QueryClient } from '@tanstack/react-query';

import type { ChallengePayload } from './form-builder/draft';
import { challengeKeys, challengeTabKey } from './queryKeys';

// 뮤테이션 옵션(순수). 무효화하는 키:
// 만들기 → 챌린지 탭, 참여·취소·내 제목 → 상세 + 챌린지 탭(제목·참여 챌린지가 바뀐다).
// 그룹 홈의 챌린지 목록(그룹 기능의 키)은 두 기능을 아는 화면(app/)이 무효화한다. 기능끼리 import를 늘리지 않으려는 것이다.
const refreshOne = (qc: QueryClient, challengeId: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: challengeKeys.detail(challengeId) }),
    qc.invalidateQueries({ queryKey: challengeTabKey }),
  ]);

export function createChallengeOptions(qc: QueryClient, create: (payload: ChallengePayload) => Promise<string>) {
  return {
    mutationFn: create,
    onSuccess: () => qc.invalidateQueries({ queryKey: challengeTabKey }),
  };
}

export function joinOptions(qc: QueryClient, join: (challengeId: string) => Promise<void>) {
  return { mutationFn: join, onSuccess: (_d: void, challengeId: string) => refreshOne(qc, challengeId) };
}

export function leaveOptions(qc: QueryClient, leave: (challengeId: string) => Promise<void>) {
  return { mutationFn: leave, onSuccess: (_d: void, challengeId: string) => refreshOne(qc, challengeId) };
}

export type CustomTitleVars = { challengeId: string; title: string | null };

export function customTitleOptions(
  qc: QueryClient,
  save: (challengeId: string, title: string | null) => Promise<void>,
) {
  return {
    mutationFn: ({ challengeId, title }: CustomTitleVars) => save(challengeId, title),
    onSuccess: (_d: void, v: CustomTitleVars) => refreshOne(qc, v.challengeId),
  };
}

export type UpdateVars = { challengeId: string; patch: Record<string, unknown> };

export function updateOptions(
  qc: QueryClient,
  update: (challengeId: string, patch: Record<string, unknown>) => Promise<void>,
) {
  return {
    mutationFn: ({ challengeId, patch }: UpdateVars) => update(challengeId, patch),
    onSuccess: (_d: void, v: UpdateVars) => refreshOne(qc, v.challengeId),
  };
}

/** 삭제 뒤에는 챌린지 탭만 다시 읽는다. 지운 챌린지 상세는 다시 읽지 않는다(없는 챌린지라 빈 화면이 된다). */
export function deleteOptions(qc: QueryClient, remove: (challengeId: string) => Promise<void>) {
  return { mutationFn: remove, onSuccess: () => qc.invalidateQueries({ queryKey: challengeTabKey }) };
}

/** 대기열 기록이 서버에 올라가면 그 챌린지의 진행률·상세와 챌린지 탭을 다시 읽는다(REC-R6, 설계 흐름 4). */
export async function invalidateAfterUpload(qc: QueryClient, challengeIds: readonly string[]): Promise<void> {
  const unique = [...new Set(challengeIds)];
  if (unique.length === 0) return;
  await Promise.all([
    ...unique.map((id) => qc.invalidateQueries({ queryKey: challengeKeys.detail(id) })),
    qc.invalidateQueries({ queryKey: challengeTabKey }),
  ]);
}

// TanStack Query 키(conventions: 기능별 queryKeys.ts 한곳).
// 참여·취소·내 제목은 `detail(id)`를, 기록 업로드 성공은 `detail(id)`와 `challengeTabKey`를 무효화한다.
export const challengeKeys = {
  all: ['challenges'] as const,
  detail: (id: string) => ['challenges', 'detail', id] as const,
  canManage: (id: string) => ['challenges', 'can-manage', id] as const,
};

/** 챌린지 탭(Task 17)의 카드 쿼리들이 모두 이 키로 시작한다(`['challenge-tab', ...]`). 접두어로 무효화한다. */
export const challengeTabKey = ['challenge-tab'] as const;

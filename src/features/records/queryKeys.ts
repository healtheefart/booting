// TanStack Query 키(conventions: 기능별 queryKeys.ts 한곳).
// 기록이 올라가면(대기열 INSERT 성공) 진행률·하루 영상·내 기록 키는 Task 17·M4 쪽이 이 폴더의 키가 아니라 자기 키로 무효화한다.
export const recordKeys = {
  all: ['records'] as const,
  context: (challengeId: string, userId: string) => ['records', 'context', challengeId, userId] as const,
};

// TanStack Query 키(conventions: 기능별 queryKeys.ts 한곳). 알림 저장(set_challenge_alarms) 뒤 `detail(id)`를 무효화한다.
export const alarmKeys = {
  all: ['challenge-alarms'] as const,
  detail: (challengeId: string) => ['challenge-alarms', challengeId] as const,
};

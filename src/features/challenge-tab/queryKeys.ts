// TanStack Query 키. 모두 `['challenge-tab', ...]`로 시작해서 `challengeTabKey` 접두어로 한꺼번에 무효화된다.
// 사용자 id를 키에 넣어 계정이 바뀌면 이전 계정의 카드가 보이지 않게 한다(AUTH-R9).
export const challengeTabKeys = {
  all: ['challenge-tab'] as const,
  cards: (userId: string) => ['challenge-tab', 'cards', userId] as const,
};

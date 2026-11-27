// TanStack Query 키. 기록 저장·삭제와 챌린지 수정은 records 기능의 invalidate.ts가 같은 키를 접두어 그대로 적어 무효화한다
// (scripts/invalidate-keys-sync.test.ts가 같은지 확인한다).
export const rankingKey = (challengeId: string) => ['ranking', challengeId] as const;

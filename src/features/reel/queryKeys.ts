// TanStack Query 키. 하루 영상 한 건 = (챌린지, 사용자, day_key).
export const reelKeys = {
  all: ['reel'] as const,
  title: (challengeId: string, userId: string, day: string, viewerId: string | null) =>
    ['reel', 'title', challengeId, userId, day, viewerId] as const,
  day: (challengeId: string, userId: string, day: string) => ['reel', challengeId, userId, day] as const,
};

// TanStack Query 키. 하루 영상 한 건 = (챌린지, 사용자, day_key).
export const reelKeys = {
  all: ['reel'] as const,
  title: (challengeId: string, userId: string, day: string, viewerId: string | null) =>
    ['reel', 'title', challengeId, userId, day, viewerId] as const,
  day: (challengeId: string, userId: string, day: string) => ['reel', challengeId, userId, day] as const,
  /** 멤버별 하루 목록(REEL-R14~R16). 챌린지 목록이면 challengeId, 그룹 목록이면 null */
  memberDay: (groupId: string, challengeId: string | null, day: string) =>
    ['reel', 'member-day', groupId, challengeId, day] as const,
  memberDayUrls: (recordIds: string[]) => ['reel', 'member-day-urls', ...recordIds] as const,
};

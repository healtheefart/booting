import { targetKey, type SocialTarget } from './target';

// 뮤테이션이 무효화하는 키: send_nudge 성공·실패 → `nudgeTargets(challengeId)`.
export const socialKeys = {
  reactions: (t: SocialTarget) => ['social', 'reactions', targetKey(t)] as const,
  comments: (t: SocialTarget) => ['social', 'comments', targetKey(t)] as const,
  member: (challengeId: string, userId: string | null) => ['social', 'member', challengeId, userId] as const,
  nudgeTargets: (challengeId: string) => ['social', 'nudge-targets', challengeId] as const,
};

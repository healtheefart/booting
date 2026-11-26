import { targetKey, type SocialTarget } from './target';

// 뮤테이션이 무효화하는 키: send_nudge 성공·실패 → `nudgeTargets(challengeId)`.
export const socialKeys = {
  reactions: (t: SocialTarget) => ['social', 'reactions', targetKey(t)] as const,
  comments: (t: SocialTarget) => ['social', 'comments', targetKey(t)] as const,
  /** 채팅 메시지 묶음(리액션 + 댓글 수). ids는 batchIds로 정렬한 것 */
  messageBatch: (ids: string[]) => ['social', 'message-batch', ids.join(',')] as const,
  messageBatchAll: ['social', 'message-batch'] as const,
  member: (challengeId: string, userId: string | null) => ['social', 'member', challengeId, userId] as const,
  nudgeTargets: (challengeId: string) => ['social', 'nudge-targets', challengeId] as const,
};

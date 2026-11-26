import { targetKey, type SocialTarget } from './target';

// 뮤테이션이 무효화하는 키: send_nudge 성공·실패 → `nudgeTargets(challengeId)`.
export const socialKeys = {
  reactions: (t: SocialTarget) => ['social', 'reactions', targetKey(t)] as const,
  comments: (t: SocialTarget) => ['social', 'comments', targetKey(t)] as const,
  /** 채팅 메시지 묶음(리액션 + 댓글 수). 그룹 기준 고정 키라 메시지가 늘어도 키가 바뀌지 않는다 */
  messageBatch: (groupId: string) => ['social', 'message-batch', groupId] as const,
  messageBatchAll: ['social', 'message-batch'] as const,
  member: (challengeId: string, userId: string | null) => ['social', 'member', challengeId, userId] as const,
  nudgeTargets: (challengeId: string) => ['social', 'nudge-targets', challengeId] as const,
};

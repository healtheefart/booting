import { targetKey, type SocialTarget } from './target';

export const socialKeys = {
  reactions: (t: SocialTarget) => ['social', 'reactions', targetKey(t)] as const,
  comments: (t: SocialTarget) => ['social', 'comments', targetKey(t)] as const,
};

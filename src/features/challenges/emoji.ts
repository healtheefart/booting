import { EMOJI_ALLOWLIST } from './emoji-allowlist';

// 챌린지 아이콘 검사(CHL-R14): 허용 목록(Emoji 11.0 이하, 피부색 변형 제외, ADR-0014)에 있는 이모지 1개만 받는다.
// 허용 목록의 항목은 모두 그래프림 1개라서, 목록에 있는지만 보면 "이모지 1개"도 함께 확인된다.
const ALLOWED = new Set(EMOJI_ALLOWLIST);

export function isAllowedEmoji(s: string): boolean {
  return ALLOWED.has(s);
}

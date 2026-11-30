import { memberDisplayName } from '@/src/features/groups';

import type { RankingEntry } from './types';

/**
 * 나간·내보낸 참여자 이름 옆에 "(나감)"을 붙인다(GRP-R16). 이름 규칙은 그룹 화면과 같은 `memberDisplayName`.
 * 멤버 목록(group_members, RLS)에 없는 사람이나 목록을 아직 못 읽었을 때는 그대로 둔다.
 */
export function markLeftMembers(
  rows: RankingEntry[],
  members: readonly { user_id: string; left_at: string | null }[] | undefined,
): RankingEntry[] {
  if (!members) return rows;
  const leftAt = new Map(members.map((m) => [m.user_id, m.left_at]));
  return rows.map((r) => {
    const left = leftAt.get(r.userId) ?? null;
    return left === null ? r : { ...r, nickname: memberDisplayName({ nickname: r.nickname, left_at: left }) };
  });
}

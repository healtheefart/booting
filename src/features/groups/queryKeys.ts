// TanStack Query 키(conventions: 기능별 queryKeys.ts 한곳).
// 뮤테이션이 무효화하는 키: 그룹 만들기·초대 수락·나가기 → `list`, 나가기는 `group(id)` 아래를 지운다.
export const groupKeys = {
  all: ['groups'] as const,
  list: ['groups', 'list'] as const,
  group: (id: string) => ['groups', 'group', id] as const,
  detail: (id: string) => ['groups', 'group', id, 'detail'] as const,
  members: (id: string) => ['groups', 'group', id, 'members'] as const,
  bans: (id: string) => ['groups', 'group', id, 'bans'] as const,
  challenges: (id: string) => ['groups', 'group', id, 'challenges'] as const,
  avatars: (paths: string[]) => ['groups', 'avatars', ...paths] as const,
  invitePreview: (code: string) => ['groups', 'invite', code] as const,
};

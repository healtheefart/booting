// 1대1 방 쿼리 키(conventions: 기능별 queryKeys.ts 한곳).
// 무효화: ensure 성공 → `find(otherId)`에 넣고 그룹 목록을 다시 읽는다. 채팅 알림 끄기 성공 → `muted`(화면이 잇는다).
// 보내기가 닫힌 방(42501)으로 실패하면 → `all`.
export const directKeys = {
  all: ['direct'] as const,
  find: (otherId: string) => ['direct', 'find', otherId] as const,
  rooms: (groupIds: readonly string[]) => ['direct', 'rooms', ...groupIds] as const,
  muted: ['direct', 'muted'] as const,
};

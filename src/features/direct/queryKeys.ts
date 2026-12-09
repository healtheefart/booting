// 1대1 방 쿼리 키(conventions: 기능별 queryKeys.ts 한곳).
// 무효화: ensure 성공 → 그룹 목록을 다시 읽는다. 첫 보내기 성공 → `find(otherId)`에 넣는다. 채팅 알림 끄기 성공 → `muted`(화면이 잇는다). 내 방 이름 저장 → `roomsAll`.
// 보내기가 닫힌 방(42501)으로 실패하면 → `all`.
export const directKeys = {
  all: ['direct'] as const,
  find: (otherId: string) => ['direct', 'find', otherId] as const,
  /** 내 방 이름을 바꾸면 이것으로 모든 방 정보를 다시 읽는다 */
  roomsAll: ['direct', 'rooms'] as const,
  rooms: (groupIds: readonly string[]) => ['direct', 'rooms', ...groupIds] as const,
  partner: (otherId: string) => ['direct', 'partner', otherId] as const,
  // 사용자 id가 없지만 로그아웃·계정 삭제 때 쿼리 캐시를 모두 비운다(queryClient.clear)
  muted: ['direct', 'muted'] as const,
};

// 채팅 쿼리 키(conventions: 기능별 queryKeys.ts 한곳).
// 뮤테이션이 무효화하는 키: mark_read 성공 → `unread()`.
export const chatKeys = {
  messages: (groupId: string) => ['chat', 'messages', groupId] as const,
  unread: () => ['chat', 'unread'] as const,
};

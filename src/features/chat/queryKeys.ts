// 채팅 쿼리 키(conventions: 기능별 queryKeys.ts 한곳).
// 뮤테이션이 무효화하는 키: mark_read 성공 → `unread()`, set_chat_muted 성공 → `muted(groupId)`.
export const chatKeys = {
  messages: (groupId: string) => ['chat', 'messages', groupId] as const,
  unread: () => ['chat', 'unread'] as const,
  muted: (groupId: string) => ['chat', 'muted', groupId] as const,
  /** 사진 서명 URL(CHAT-R5). 무효화하지 않고 만료 전에 다시 받는다 */
  imageUrl: (path: string) => ['chat', 'image-url', path] as const,
};

// 쪽지 쿼리 키(conventions: 기능별 queryKeys.ts 한곳).
// details: 화면에 보이는 쪽지 묶음과 답장 메시지 묶음이 키다. Realtime으로 답장 메시지가 오면 키가 바뀌어 다시 읽는다(폴링 없음).
// videos: 답장 영상 서명 URL(경로 묶음).
export const noteKeys = {
  all: ['notes'] as const,
  details: (roomId: string, noteIds: readonly string[], replyIds: readonly string[]) =>
    ['notes', 'details', roomId, noteIds.join(','), replyIds.join(',')] as const,
  videos: (paths: readonly string[]) => ['notes', 'videos', ...paths] as const,
};

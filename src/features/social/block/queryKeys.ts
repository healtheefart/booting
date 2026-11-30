// 차단 쿼리 키(conventions: 기능별 queryKeys.ts 한곳).
// 뮤테이션이 무효화하는 키: block_user·unblock_user 성공 → `mine`과 그 밖의 모든 쿼리(기록·하루 영상·댓글·진행률이
// 차단에 따라 달라진다). 부르는 쪽이 `keep`으로 넘긴 접두어(채팅 메시지 캐시 등)는 다시 읽지 않는다(blockChangedFilter).
export const blockKeys = {
  mine: ['social', 'blocks', 'mine'] as const,
};

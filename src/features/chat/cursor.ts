import { compareMessages, hasServerTime, type ChatMessage } from './message-cache';

// 이전 메시지 불러오기 커서(CHAT-R4)와 다시 연결 뒤 빠진 메시지 다시 받기 기준(CHAT-R3).
// 둘 다 서버 시각이 있는 행만 본다. 낙관적 메시지(pending·failed)와 이미 저장됨으로 sent가 된 메시지(clientTime)의
// created_at은 기기 시각이라 기준이 될 수 없다.

/** 가장 오래된 서버 행의 (created_at, id). 다음 페이지는 이보다 오래된 행을 `(created_at, id) <` 로 읽는다. */
export function olderCursor(list: ChatMessage[]): { created_at: string; id: string } | null {
  let oldest: ChatMessage | null = null;
  for (const m of list) {
    if (!hasServerTime(m)) continue;
    if (!oldest || compareMessages(m, oldest) > 0) oldest = m;
  }
  return oldest ? { created_at: oldest.created_at, id: oldest.id } : null;
}

/** pending·failed·clientTime을 뺀 가장 최근 created_at. 이 시각 이후 메시지를 다시 받는다. */
export function resyncSince(list: ChatMessage[]): string | null {
  let newest: ChatMessage | null = null;
  for (const m of list) {
    if (!hasServerTime(m)) continue;
    if (!newest || compareMessages(m, newest) < 0) newest = m;
  }
  return newest ? newest.created_at : null;
}

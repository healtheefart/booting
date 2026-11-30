// 차단 표시 판정(SOC-R12). 서버 조회(chat_messages)는 is_blocked_sender를 DB가 계산해 준다.
// Realtime 이벤트(messages 표 그대로)와 차단·해제 직후 캐시는 앱이 내 차단 목록으로 맞춘다.

/** 보낸 사람을 내가 차단했는가. 보낸 사람이 없으면(시스템 메시지) false. */
export function isBlockedSender(senderId: string | null, blockedIds: ReadonlySet<string>): boolean {
  return senderId !== null && blockedIds.has(senderId);
}

/**
 * 차단(blocked = true)·해제 직후 그 사람이 보낸 행의 is_blocked_sender를 바꾼다.
 * 보낸 사람이 없는 행(활동 소식)은 다음 조회에서 서버 값으로 맞춰진다. 바뀐 행이 없으면 같은 배열을 돌려준다.
 */
export function markBlockedSender<T extends { sender_id: string | null; is_blocked_sender?: boolean }>(
  rows: T[],
  userId: string,
  blocked: boolean,
): T[] {
  let changed = false;
  const next = rows.map((r) => {
    if (r.sender_id !== userId || (r.is_blocked_sender ?? false) === blocked) return r;
    changed = true;
    return { ...r, is_blocked_sender: blocked };
  });
  return changed ? next : rows;
}

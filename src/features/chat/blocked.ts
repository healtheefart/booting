import type { QueryClient } from '@tanstack/react-query';

import { isBlockedSender, markBlockedSender } from '@/src/features/social';

import type { ChatMessage } from './message-cache';
import { mapPages, type MessagePages } from './message-pages';
import { chatKeys } from './queryKeys';

// 채팅의 차단 표시(SOC-R12). 조회는 view chat_messages가 is_blocked_sender를 계산해 주고,
// 차단·해제 직후와 Realtime 이벤트(messages 표 그대로)는 여기서 내 차단 목록으로 맞춘다.

/** 차단(blocked = true)·해제 직후 그 사람이 보낸 메시지를 모든 페이지에서 접고 편다. 다시 읽지 않는다(보내는 중 유지). */
export function applyBlockedSender(
  data: MessagePages | undefined,
  userId: string,
  blocked: boolean,
): MessagePages | undefined {
  return mapPages(data, (list) => markBlockedSender(list, userId, blocked));
}

export type RealtimeBlockAction = { kind: 'add'; message: ChatMessage } | { kind: 'resync' };

/**
 * Realtime으로 온 메시지 처리. 보낸 사람이 있으면 내 차단 목록으로 표시를 붙여 바로 합친다.
 * 시스템 메시지(활동 소식)는 기록 주인을 앱이 알 수 없으므로, 차단한 사람이 있으면 서버(chat_messages)에서 다시 받는다.
 */
export function realtimeBlockAction(m: ChatMessage, blockedIds: ReadonlySet<string>): RealtimeBlockAction {
  if (m.sender_id === null && blockedIds.size > 0) return { kind: 'resync' };
  return { kind: 'add', message: { ...m, is_blocked_sender: isBlockedSender(m.sender_id, blockedIds) } };
}

/** 차단·해제 뒤 다시 읽지 않을 채팅 키 접두어(모든 그룹의 메시지 캐시). setChatSenderBlocked가 직접 고친다 */
export const chatBlockKeep: readonly (readonly unknown[])[] = [chatKeys.messages('').slice(0, 2)];

/** 붙은 메시지 미리보기 캐시 접두어(CHAT-R19) */
const replyPreviewPrefix = chatKeys.replyMessages('', []).slice(0, 2);

/**
 * 모든 그룹의 채팅 캐시에서 그 사람의 메시지를 접거나(차단) 편다(해제).
 * 답장에 붙은 메시지 미리보기 캐시도 함께 고쳐, 차단 즉시 "볼 수 없는 메시지예요"가 된다(CHAT-R19).
 */
export function setChatSenderBlocked(qc: Pick<QueryClient, 'setQueriesData'>, userId: string, blocked: boolean): void {
  qc.setQueriesData<MessagePages>({ queryKey: chatBlockKeep[0] }, (d) => applyBlockedSender(d, userId, blocked));
  qc.setQueriesData<ChatMessage[]>({ queryKey: replyPreviewPrefix }, (d) =>
    Array.isArray(d) ? markBlockedSender(d, userId, blocked) : d,
  );
}

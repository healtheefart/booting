import type { InfiniteData } from '@tanstack/react-query';

import { olderCursor } from './cursor';
import { mergeMessages, type ChatMessage } from './message-cache';
import { CHAT_LIMITS } from './strings';

// 채팅 무한 스크롤 캐시(CHAT-R3, R4). 페이지 0이 가장 최근 묶음이고, 새 메시지(보내기·Realtime·재동기화)는 페이지 0에 합친다.

export type MessageCursor = { created_at: string; id: string };
export type MessagePages = InfiniteData<ChatMessage[], MessageCursor | null>;

/** 마지막으로 받은 페이지가 다 찼으면 그 페이지의 가장 오래된 서버 행이 다음 커서. 아니면 더 없음. */
export function nextPageParam(lastPage: ChatMessage[]): MessageCursor | undefined {
  if (lastPage.length < CHAT_LIMITS.pageSize) return undefined;
  return olderCursor(lastPage) ?? undefined;
}

/** 모든 페이지를 id 하나씩, 최신이 앞인 목록으로 */
export function flattenPages(data: { pages: ChatMessage[][] } | undefined): ChatMessage[] {
  return data ? mergeMessages([], data.pages.flat()) : [];
}

/** 첫 페이지에 합친다. 캐시가 아직 없으면 그대로 둔다(처음 조회가 서버에서 다 받는다). */
export function prependMessages(data: MessagePages | undefined, incoming: ChatMessage[]): MessagePages | undefined {
  if (!data) return data;
  const [first = [], ...rest] = data.pages;
  return {
    ...data,
    pages: [mergeMessages(first, incoming), ...rest],
    pageParams: data.pages.length === 0 ? [null] : data.pageParams,
  };
}

export function mapPages(
  data: MessagePages | undefined,
  fn: (list: ChatMessage[]) => ChatMessage[],
): MessagePages | undefined {
  return data ? { ...data, pages: data.pages.map(fn) } : data;
}

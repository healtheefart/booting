import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import type { ChatMessage } from './message-cache';
import { fetchReplyMessages, fetchReplyRecords } from './queries';
import { chatKeys } from './queryKeys';
import { LOOKUP_FAILED, replyRefOf, type QuoteLookup, type ReplyTarget } from './reply';

// 답장에 붙은 원래 것 읽기(CHAT-R19). 이미 불러온 채팅 행(차단 표시 포함)을 먼저 쓰고, 없는 것만 묶어서 한 번 읽는다.
// 메시지는 chat_messages view, 기록은 records RLS 조회다(queries.ts). 폴링하지 않는다.
// 기록 썸네일 서명 URL(1시간)은 50분 동안만 새것으로 본다.
const RECORD_STALE_MS = 50 * 60 * 1000;

const uniqueSorted = (ids: string[]) => [...new Set(ids)].sort();

export function useReplyLookup(
  groupId: string,
  messages: ChatMessage[],
  pending: ReplyTarget | null,
  nameOf: (userId: string | null) => string,
): QuoteLookup {
  const loaded = new Map(messages.map((m) => [m.id, m]));
  const refs = messages.flatMap((m) => {
    const ref = replyRefOf(m);
    return ref?.id ? [{ kind: ref.kind, id: ref.id }] : [];
  });
  if (pending) refs.push(pending);
  const messageIds = uniqueSorted(refs.filter((r) => r.kind === 'message' && !loaded.has(r.id)).map((r) => r.id));
  const recordIds = uniqueSorted(refs.filter((r) => r.kind === 'record').map((r) => r.id));

  const messageQuery = useQuery({
    queryKey: chatKeys.replyMessages(groupId, messageIds),
    queryFn: () => fetchReplyMessages(getSupabase(), groupId, messageIds),
    enabled: messageIds.length > 0,
    staleTime: Infinity,
  });
  const recordQuery = useQuery({
    queryKey: chatKeys.replyRecords(recordIds),
    queryFn: () => fetchReplyRecords(getSupabase(), recordIds),
    enabled: recordIds.length > 0,
    staleTime: RECORD_STALE_MS,
  });

  return {
    message: (id) => {
      const cached = loaded.get(id);
      if (cached) return cached;
      if (messageQuery.data) return messageQuery.data.find((m) => m.id === id) ?? null;
      return messageQuery.isError ? LOOKUP_FAILED : undefined;
    },
    record: (id) => {
      if (recordQuery.data) return recordQuery.data.find((r) => r.id === id) ?? null;
      return recordQuery.isError ? LOOKUP_FAILED : undefined;
    },
    nameOf,
  };
}

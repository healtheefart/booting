import { useQueries, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import type { ChatMessage } from './message-cache';
import { fetchReplyMessages, fetchReplyRecords } from './queries';
import { chatKeys } from './queryKeys';
import { LOOKUP_FAILED, replyRefOf, type QuoteLookup, type RecordQuote, type ReplyTarget } from './reply';

// 답장에 붙은 원래 것 읽기(CHAT-R19). 이미 불러온 채팅 행(차단 표시 포함)을 먼저 쓰고, 없는 것만 묶어서 읽는다.
// 메시지는 chat_messages view, 기록은 records RLS 조회다(queries.ts). 폴링하지 않는다.
// 한 번 읽은 묶음은 캐시에 남겨 계속 본다: 새 답장이 오거나 이전 대화를 불러와도 이미 보이던 미리보기가
// '불러오고 있어요…'로 돌아가지 않고, 읽은 id(결과에 없던 것 포함)는 다시 읽지 않는다. 새 id만 새 묶음으로 읽는다.
// 차단·해제 때 setChatSenderBlocked가 이 묶음들을 직접 고치고, 여기서 모두 지켜보므로 바로 반영된다.
// 기록 썸네일 서명 URL(1시간)은 50분 동안만 새것으로 본다.
const RECORD_STALE_MS = 50 * 60 * 1000;

const uniqueSorted = (ids: string[]) => [...new Set(ids)].sort();

type Batch<T> = { ids: string[]; data: T[] | undefined; isError: boolean };

/** prefix 아래 이미 있는 묶음 + 아직 안 읽은 id 묶음 하나를 지켜본다 */
function useBatches<T extends { id: string }>(o: {
  prefix: QueryKey;
  keyOf: (ids: string[]) => QueryKey;
  wanted: string[];
  fetch: (ids: string[]) => Promise<T[]>;
  staleTime: number;
}): Batch<T>[] {
  const qc = useQueryClient();
  const idsOf = (key: QueryKey) => key.slice(o.prefix.length) as string[];
  const known = qc
    .getQueryCache()
    .findAll({ queryKey: o.prefix })
    .map((q) => q.queryKey);
  const seen = new Set(known.flatMap(idsOf));
  const missing = uniqueSorted(o.wanted.filter((id) => !seen.has(id)));
  const keys = missing.length > 0 ? [...known, o.keyOf(missing)] : known;
  const results = useQueries({
    queries: keys.map((key) => {
      const ids = idsOf(key);
      return { queryKey: key, queryFn: () => o.fetch(ids), staleTime: o.staleTime };
    }),
  });
  return keys.map((key, i) => ({
    ids: idsOf(key),
    data: results[i]?.data,
    isError: results[i]?.isError ?? false,
  }));
}

/** 그 id를 담은 묶음에서 찾는다. 읽었는데 없으면 null, 아직이면 undefined, 실패면 LOOKUP_FAILED */
function pick<T extends { id: string }>(batches: Batch<T>[], id: string): T | null | undefined | typeof LOOKUP_FAILED {
  let failed = false;
  for (const b of batches) {
    if (!b.ids.includes(id)) continue;
    if (b.data) return b.data.find((x) => x.id === id) ?? null;
    if (b.isError) failed = true;
  }
  return failed ? LOOKUP_FAILED : undefined;
}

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

  const messageBatches = useBatches<ChatMessage>({
    prefix: chatKeys.replyMessages(groupId, []),
    keyOf: (ids) => chatKeys.replyMessages(groupId, ids),
    wanted: refs.filter((r) => r.kind === 'message' && !loaded.has(r.id)).map((r) => r.id),
    fetch: (ids) => fetchReplyMessages(getSupabase(), groupId, ids),
    staleTime: Infinity,
  });
  const recordBatches = useBatches<RecordQuote>({
    prefix: chatKeys.replyRecords([]),
    keyOf: (ids) => chatKeys.replyRecords(ids),
    wanted: refs.filter((r) => r.kind === 'record').map((r) => r.id),
    fetch: (ids) => fetchReplyRecords(getSupabase(), ids),
    staleTime: RECORD_STALE_MS,
  });

  return {
    message: (id) => loaded.get(id) ?? pick(messageBatches, id),
    record: (id) => pick(recordBatches, id),
    nameOf,
  };
}

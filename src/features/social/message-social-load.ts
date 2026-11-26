import type { QueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { mergeMessageSocial, missingIds, type MessageSocial } from './message-batch';
import { fetchMessageSocial } from './queries';

// 채팅 메시지 묶음 캐시(그룹 기준 고정 키)에 일부 메시지만 읽어 합친다. 메시지가 하나 늘 때마다 전체를 다시 읽지 않기 위해서다.

/**
 * 새로 생긴 메시지 id만 읽어 합친다. 처음 읽기가 끝나기 전(값 없음)에는 아무것도 하지 않는다(그 읽기가 전부 읽는다).
 * `inflight`는 읽는 중인 id로, 겹쳐 읽지 않게 한다. 실패하면 던지지 않고 표시만 지운다:
 * 못 읽은 메시지는 다음 읽기(화면에 다시 포커스, 토글·댓글 뒤)에서 채워진다.
 */
export async function loadMissingMessageSocial(
  queryClient: QueryClient,
  key: readonly unknown[],
  ids: string[],
  me: string,
  inflight: Set<string>,
): Promise<void> {
  const data = queryClient.getQueryData<MessageSocial>(key);
  if (data === undefined) return;
  const need = missingIds(data, ids).filter((id) => !inflight.has(id));
  if (need.length === 0) return;
  need.forEach((id) => inflight.add(id));
  try {
    const part = await fetchMessageSocial(getSupabase(), need, me);
    queryClient.setQueryData<MessageSocial | undefined>(key, (old) => mergeMessageSocial(old, part));
  } catch {
    // 위 설명: 다음 읽기에서 다시 채운다
  } finally {
    need.forEach((id) => inflight.delete(id));
  }
}

/** 토글·댓글 뒤 그 메시지 하나만 다시 읽어 바꿔 넣는다. 못 읽으면 묶음 전체를 무효화해 서버 값에 맞춘다. */
export async function refreshMessageSocial(
  queryClient: QueryClient,
  key: readonly unknown[],
  id: string,
  me: string,
): Promise<void> {
  try {
    const part = await fetchMessageSocial(getSupabase(), [id], me);
    queryClient.setQueryData<MessageSocial | undefined>(key, (old) => mergeMessageSocial(old, part));
  } catch {
    await queryClient.invalidateQueries({ queryKey: key });
  }
}

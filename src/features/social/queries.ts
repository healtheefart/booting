import type { SupabaseClient } from '@supabase/supabase-js';

import { BATCH_SIZE, chunkIds, splitMessageSocial, type MessageSocial } from './message-batch';
import { isCurrentMember } from './membership';
import { parseMessageReactionRows, parseReactionRows } from './parsers';
import { summarizeReactions, type ReactionKind, type ReactionSummary } from './reactions';
import { targetFilter, toRpcArgs, type SocialTarget } from './target';

// 읽기는 RLS가 같은 그룹 멤버만 통과시킨다(SOC-R4). 오류는 던진다(메시지에 서버 오류 코드가 든다).

/** 대상의 리액션을 6종 요약(개수, 내가 눌렀는지)으로 읽는다. */
export async function fetchReactions(
  client: SupabaseClient,
  target: SocialTarget,
  me: string,
): Promise<ReactionSummary[]> {
  const res = await client.from('reactions').select('kind, user_id').match(targetFilter(target));
  if (res.error) throw new Error(res.error.message);
  return summarizeReactions(parseReactionRows(res.data), me);
}

/** 리액션을 켜거나 끈다. 실패하면 던진다. */
export async function toggleReaction(client: SupabaseClient, target: SocialTarget, kind: ReactionKind): Promise<void> {
  const res = await client.rpc('toggle_reaction', { ...toRpcArgs(target), p_kind: kind });
  if (res.error) throw new Error(res.error.message);
}

/** 내가 그 챌린지 그룹의 현재 멤버인지. 챌린지를 읽을 수 없으면(RLS) 멤버가 아니다. */
export async function fetchIsMember(client: SupabaseClient, challengeId: string, userId: string): Promise<boolean> {
  const challenge = await client.from('challenges').select('group_id').eq('id', challengeId).maybeSingle();
  if (challenge.error) throw new Error(challenge.error.message);
  if (challenge.data === null) return false;
  const member = await client
    .from('group_members')
    .select('left_at')
    .eq('group_id', challenge.data.group_id as string)
    .eq('user_id', userId)
    .maybeSingle();
  if (member.error) throw new Error(member.error.message);
  return isCurrentMember(member.data as { left_at: string | null } | null);
}

/**
 * 채팅 메시지 id 묶음의 리액션을 한 번씩(100개 넘으면 나눠서) 읽어 메시지별로 나눈다(N+1 금지).
 * RLS가 같은 그룹 멤버만 통과시킨다(SOC-R4).
 */
export async function fetchMessageSocial(client: SupabaseClient, ids: string[], me: string): Promise<MessageSocial> {
  const parts = await Promise.all(
    chunkIds(ids, BATCH_SIZE).map(async (chunk) => {
      const reactions = await client.from('reactions').select('message_id, kind, user_id').in('message_id', chunk);
      if (reactions.error) throw new Error(reactions.error.message);
      return parseMessageReactionRows(reactions.data);
    }),
  );
  return splitMessageSocial(ids, parts.flat(), me);
}

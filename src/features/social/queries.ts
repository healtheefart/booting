import type { SupabaseClient } from '@supabase/supabase-js';

import { isCurrentMember } from './membership';
import { parseCommentRows, parseNicknameRows, parseReactionRows } from './parsers';
import { summarizeReactions, type ReactionKind, type ReactionSummary } from './reactions';
import { targetFilter, toRpcArgs, type SocialTarget } from './target';

// 읽기는 RLS가 같은 그룹 멤버만 통과시킨다(SOC-R4). 오류는 던진다(메시지에 서버 오류 코드가 든다).

export type CommentItem = {
  id: string;
  userId: string | null;
  authorDeleted: boolean;
  nickname: string | null;
  body: string;
  createdAt: string;
};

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

/** 지우지 않은 댓글을 작성 시각순으로 읽고, 작성자 닉네임(같은 그룹 멤버 프로필)을 붙인다. */
export async function fetchComments(client: SupabaseClient, target: SocialTarget): Promise<CommentItem[]> {
  const res = await client
    .from('comments')
    .select('id, user_id, author_deleted, body, created_at')
    .match(targetFilter(target))
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (res.error) throw new Error(res.error.message);
  const rows = parseCommentRows(res.data);
  const ids = [...new Set(rows.flatMap((r) => (r.user_id === null ? [] : [r.user_id])))];
  let names: Record<string, string | null> = {};
  if (ids.length > 0) {
    const profiles = await client.from('public_profiles').select('id, nickname').in('id', ids);
    if (profiles.error) throw new Error(profiles.error.message);
    names = parseNicknameRows(profiles.data);
  }
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    authorDeleted: r.author_deleted,
    nickname: r.user_id === null ? null : (names[r.user_id] ?? null),
    body: r.body,
    createdAt: r.created_at,
  }));
}

/** 댓글을 남긴다. `id`는 클라이언트가 만든 값이라 재시도해도 한 번만 저장된다. 본문은 앞뒤 공백을 뗀다. */
export async function addComment(
  client: SupabaseClient,
  target: SocialTarget,
  id: string,
  body: string,
): Promise<void> {
  const res = await client.rpc('add_comment', { p_id: id, ...toRpcArgs(target), p_body: body.trim() });
  if (res.error) throw new Error(res.error.message);
}

export async function deleteComment(client: SupabaseClient, id: string): Promise<void> {
  const res = await client.rpc('delete_comment', { p_id: id });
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

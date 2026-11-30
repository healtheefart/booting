import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// 차단 읽기·쓰기(SOC-R6). 누구를 차단할 수 있는지와 거르기는 DB(block_user, RLS, chat_messages)가 판정한다.

export type BlockedUser = { userId: string; nickname: string | null; avatarUrl: string | null; blockedAt: string };

const rowsSchema = z.array(
  z.object({
    user_id: z.string(),
    nickname: z.string().nullable(),
    avatar_url: z.string().nullable(),
    blocked_at: z.string(),
  }),
);

/** 내 차단 목록(최근 차단한 사람부터) */
export async function fetchMyBlocks(client: SupabaseClient): Promise<BlockedUser[]> {
  const { data, error } = await client.rpc('my_blocks');
  if (error) throw error;
  return rowsSchema
    .parse(data)
    .map((r) => ({ userId: r.user_id, nickname: r.nickname, avatarUrl: r.avatar_url, blockedAt: r.blocked_at }));
}

export async function blockUser(client: SupabaseClient, userId: string): Promise<void> {
  const { error } = await client.rpc('block_user', { p_user_id: userId });
  if (error) throw error;
}

export async function unblockUser(client: SupabaseClient, userId: string): Promise<void> {
  const { error } = await client.rpc('unblock_user', { p_user_id: userId });
  if (error) throw error;
}

const startsWith = (key: readonly unknown[], prefix: readonly unknown[]) => prefix.every((p, i) => key[i] === p);

/**
 * 차단·해제 뒤 다시 읽을 쿼리. 기록·하루 영상·댓글·진행률·차단 목록이 모두 바뀌므로 전부 다시 읽되,
 * keep 접두어(다시 읽으면 보내는 중 메시지가 사라지는 채팅 캐시 등)는 부르는 쪽이 직접 고친다.
 */
export const blockChangedFilter =
  (keep: readonly (readonly unknown[])[]) =>
  (q: { queryKey: readonly unknown[] }): boolean =>
    !keep.some((prefix) => startsWith(q.queryKey, prefix));

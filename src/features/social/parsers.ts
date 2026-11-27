import { z } from 'zod';

// 리액션·댓글 조회 결과를 좁힌다(외부 입력은 zod로 검증).

const reactionRow = z.object({ kind: z.string(), user_id: z.string() });
const commentRow = z.object({
  id: z.string(),
  user_id: z.string().nullable(),
  author_deleted: z.boolean(),
  body: z.string(),
  created_at: z.string(),
});
const nicknameRow = z.object({ id: z.string(), nickname: z.string().nullable() });

export type CommentRow = z.infer<typeof commentRow>;

export function parseReactionRows(data: unknown): { kind: string; user_id: string }[] {
  return z.array(reactionRow).parse(data ?? []);
}

export function parseCommentRows(data: unknown): CommentRow[] {
  return z.array(commentRow).parse(data ?? []);
}

export function parseNicknameRows(data: unknown): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const r of z.array(nicknameRow).parse(data ?? [])) out[r.id] = r.nickname;
  return out;
}

const messageReactionRow = z.object({ message_id: z.string(), kind: z.string(), user_id: z.string() });
const messageCommentRow = z.object({ message_id: z.string() });

export function parseMessageReactionRows(data: unknown): { message_id: string; kind: string; user_id: string }[] {
  return z.array(messageReactionRow).parse(data ?? []);
}

export function parseMessageCommentRows(data: unknown): { message_id: string }[] {
  return z.array(messageCommentRow).parse(data ?? []);
}

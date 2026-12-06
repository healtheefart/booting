import type { ChatMessage } from './message-cache';

// 답장 대상 칸(CHAT-R19). 보내기·조회가 쓰는 작은 순수 부분이다(화면 판단은 reply.ts).

export type ReplyTarget = { kind: 'message'; id: string } | { kind: 'record'; id: string };

/** 받은 행에 붙은 것. id가 null이면 원래 것이 지워졌다 */
export type ReplyRef = { kind: 'message' | 'record'; id: string | null };

export type ReplyColumns = {
  reply_kind: 'message' | 'record';
  reply_to_message_id: string | null;
  reply_to_record_id: string | null;
};

export function replyRefOf(m: ChatMessage): ReplyRef | null {
  if (m.reply_kind === 'message') return { kind: 'message', id: m.reply_to_message_id ?? null };
  if (m.reply_kind === 'record') return { kind: 'record', id: m.reply_to_record_id ?? null };
  return null;
}

/** insert에 넣을 답장 칸. 답장이 아니면 빈 객체(칸을 넣지 않는다) */
export function replyColumns(target: ReplyTarget | null | undefined): ReplyColumns | Record<string, never> {
  if (!target) return {};
  return target.kind === 'message'
    ? { reply_kind: 'message', reply_to_message_id: target.id, reply_to_record_id: null }
    : { reply_kind: 'record', reply_to_message_id: null, reply_to_record_id: target.id };
}

/** 보낼 대상 → 그릴 때 쓰는 붙은 것 */
export const refOfTarget = (t: ReplyTarget): ReplyRef => ({ kind: t.kind, id: t.id });

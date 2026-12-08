import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// 쪽지 보내기(NOTE-R1, R2, R9). 받는 사람·제한·방 판정은 send_note가 한다(core-beliefs 7). 오류는 던진다.

/** send_note 거절. code는 서버 메시지(invalid_note_body, not_member, direct_closed, invalid_recipients) */
export class NoteRpcError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'NoteRpcError';
    this.code = code;
  }
}

export type NoteSkip = { userId: string; reason: 'pending' | 'daily_limit' };
export type NoteSendResult = { sent: string[]; skipped: NoteSkip[] };

const resultSchema = z.object({
  sent: z.array(z.string()),
  skipped: z.array(z.object({ user_id: z.string(), reason: z.enum(['pending', 'daily_limit']) })),
});

/**
 * 쪽지를 보낸다. recipientIds가 null이면 그룹 방은 "전체", 1대1 방은 상대다.
 * skipped는 보내기 제한(NOTE-R9)으로 빠진 사람이다.
 */
export async function sendNote(
  client: SupabaseClient,
  roomId: string,
  body: string,
  recipientIds: string[] | null,
): Promise<NoteSendResult> {
  const { data, error } = await client.rpc('send_note', {
    p_room_id: roomId,
    p_body: body,
    // 생성 타입이 null 불가로 적지만 send_note는 null(전체·1대1)을 받는다(M8-T2 saveNotifySettings와 같은 방식)
    p_recipient_ids: recipientIds as string[],
  });
  if (error) throw new NoteRpcError(error.message);
  const r = resultSchema.parse(data);
  return { sent: r.sent, skipped: r.skipped.map((x) => ({ userId: x.user_id, reason: x.reason })) };
}

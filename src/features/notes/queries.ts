import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// 채팅 속 쪽지의 상세(CHAT-R16, NOTE-R11). 읽기 권한은 RLS가 판정한다(방 멤버만, 신고로 숨긴 답장 행은 빠짐).
// 메시지마다 읽지 않고, 보이는 쪽지 묶음으로 notes·note_recipients를 한 번씩 읽는다.

export type NoteRecipient = {
  recipientId: string;
  repliedAt: string | null;
  /** 답장 영상(records 버킷). 보관 기간이 지나면 null(NOTE-R10) */
  videoPath: string | null;
  memo: string | null;
};

export type NoteDetail = {
  id: string;
  senderId: string;
  audience: 'all' | 'some' | 'direct';
  expiresAt: string;
  body: string;
  recipients: NoteRecipient[];
};

/** 채팅 메시지 중 쪽지에 필요한 칸(chat의 ChatMessage를 그대로 받는다) */
export type NoteMessageRef = { id: string; type: string; note_id?: string | null };

const noteRowSchema = z.object({
  id: z.string(),
  sender_id: z.string(),
  audience: z.enum(['all', 'some', 'direct']),
  expires_at: z.string(),
  body: z.string(),
});
const recipientRowSchema = z.object({
  note_id: z.string(),
  recipient_id: z.string(),
  replied_at: z.string().nullable(),
  video_path: z.string().nullable(),
  memo: z.string().nullable(),
});

const sortedUnique = (xs: string[]): string[] => [...new Set(xs)].sort();

/** 보이는 메시지의 쪽지 id 묶음과 답장 메시지 id 묶음(쿼리 키용, 정렬·중복 없음) */
export function noteRefsOf(messages: readonly NoteMessageRef[]): { noteIds: string[]; replyIds: string[] } {
  const noteIds: string[] = [];
  const replyIds: string[] = [];
  for (const m of messages) {
    if ((m.type !== 'note' && m.type !== 'note_reply') || !m.note_id) continue;
    noteIds.push(m.note_id);
    if (m.type === 'note_reply') replyIds.push(m.id);
  }
  return { noteIds: sortedUnique(noteIds), replyIds: sortedUnique(replyIds) };
}

/** 쪽지 id → 상세. 볼 수 없는 쪽지는 결과에 없다. 오류는 던진다 */
export async function fetchNoteDetails(client: SupabaseClient, noteIds: string[]): Promise<Record<string, NoteDetail>> {
  if (noteIds.length === 0) return {};
  const [notes, recipients] = await Promise.all([
    client.from('notes').select('id, sender_id, audience, expires_at, body').in('id', noteIds),
    client.from('note_recipients').select('note_id, recipient_id, replied_at, video_path, memo').in('note_id', noteIds),
  ]);
  if (notes.error) throw notes.error;
  if (recipients.error) throw recipients.error;
  const out: Record<string, NoteDetail> = {};
  for (const n of z.array(noteRowSchema).parse(notes.data)) {
    out[n.id] = {
      id: n.id,
      senderId: n.sender_id,
      audience: n.audience,
      expiresAt: n.expires_at,
      body: n.body,
      recipients: [],
    };
  }
  for (const r of z.array(recipientRowSchema).parse(recipients.data)) {
    out[r.note_id]?.recipients.push({
      recipientId: r.recipient_id,
      repliedAt: r.replied_at,
      videoPath: r.video_path,
      memo: r.memo,
    });
  }
  return out;
}

/** 상세들의 답장 영상 경로(서명 URL을 받을 것) */
export function replyVideoPaths(details: Record<string, NoteDetail>): string[] {
  const paths: string[] = [];
  for (const d of Object.values(details)) {
    for (const r of d.recipients) if (r.videoPath) paths.push(r.videoPath);
  }
  return sortedUnique(paths);
}

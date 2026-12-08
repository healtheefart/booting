import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { createSignedUrlMap } from '@/src/lib/storage-urls';

import { CHAT_IMAGE } from './image';
import type { ChatMessage } from './message-cache';
import type { MessageCursor } from './message-pages';
import type { RecordQuote } from './reply';
import { replyColumns, type ReplyTarget } from './reply-target';
import { isAlreadySaved } from './send-result';
import { CHAT_LIMITS } from './strings';
import { systemMessageRoute } from './system-route';

// 채팅 읽기·쓰기(CHAT-R1~R6, R10, R12). 권한은 RLS·RPC가 판정한다(core-beliefs 7). 오류는 던진다.

export const MESSAGE_COLUMNS =
  'id, group_id, sender_id, type, body, ref_type, ref_id, created_at, reply_kind, reply_to_message_id, reply_to_record_id, note_id';
/** 조회용 view(messages + 차단 표시, SOC-R12). 쓰기와 Realtime은 messages 표 그대로다 */
const CHAT_VIEW = 'chat_messages';
/** author_deleted: 계정을 지운 작성자(SOC-R13). 앱은 "탈퇴한 사용자"로 보여 준다 */
const CHAT_VIEW_COLUMNS = `${MESSAGE_COLUMNS}, is_blocked_sender, author_deleted`;

const messageRowSchema = z.object({
  id: z.string(),
  group_id: z.string(),
  sender_id: z.string().nullable(),
  // note·note_reply: 쪽지와 쪽지 답장(CHAT-R16). 상세는 features/notes가 note_id로 읽는다
  type: z.enum(['text', 'image', 'system', 'note', 'note_reply']),
  body: z.string().nullable(),
  ref_type: z.string().nullable(),
  ref_id: z.string().nullable(),
  created_at: z.string(),
  is_blocked_sender: z.boolean().optional(),
  author_deleted: z.boolean().optional(),
  reply_kind: z.enum(['message', 'record']).nullable().optional(),
  reply_to_message_id: z.string().nullable().optional(),
  reply_to_record_id: z.string().nullable().optional(),
  note_id: z.string().nullable().optional(),
});

const pick = (r: z.infer<typeof messageRowSchema>): ChatMessage => ({
  id: r.id,
  group_id: r.group_id,
  sender_id: r.sender_id,
  type: r.type,
  body: r.body,
  ref_type: r.ref_type,
  ref_id: r.ref_id,
  created_at: r.created_at,
  ...(r.is_blocked_sender === undefined ? {} : { is_blocked_sender: r.is_blocked_sender }),
  ...(r.author_deleted === undefined ? {} : { author_deleted: r.author_deleted }),
  ...(r.reply_kind === undefined ? {} : { reply_kind: r.reply_kind }),
  ...(r.reply_to_message_id === undefined ? {} : { reply_to_message_id: r.reply_to_message_id }),
  ...(r.reply_to_record_id === undefined ? {} : { reply_to_record_id: r.reply_to_record_id }),
  ...(r.note_id === undefined ? {} : { note_id: r.note_id }),
});

/** Realtime payload 등 외부 입력 한 행. 모양이 다르면 null(무시한다). */
export function parseMessageRow(raw: unknown): ChatMessage | null {
  const r = messageRowSchema.safeParse(raw);
  return r.success ? pick(r.data) : null;
}

const parseRows = (rows: unknown): ChatMessage[] => z.array(messageRowSchema).parse(rows).map(pick);

/** 최근 메시지부터 한 페이지. cursor가 있으면 그보다 오래된 것((created_at, id) <). */
export async function fetchMessagesPage(
  client: SupabaseClient,
  groupId: string,
  cursor: MessageCursor | null,
): Promise<ChatMessage[]> {
  let q = client.from(CHAT_VIEW).select(CHAT_VIEW_COLUMNS).eq('group_id', groupId);
  if (cursor) {
    // 값에 `+`·`:`가 들어 있어 PostgREST 큰따옴표로 감싼다
    q = q.or(`created_at.lt."${cursor.created_at}",and(created_at.eq."${cursor.created_at}",id.lt."${cursor.id}")`);
  }
  const { data, error } = await q
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(CHAT_LIMITS.pageSize);
  if (error) throw error;
  return parseRows(data);
}

/** since 시각 이후(같은 시각 포함) 메시지. 최대 resyncMax개, 최신이 앞. */
export async function fetchMessagesSince(
  client: SupabaseClient,
  groupId: string,
  since: string,
): Promise<ChatMessage[]> {
  const { data, error } = await client
    .from(CHAT_VIEW)
    .select(CHAT_VIEW_COLUMNS)
    .eq('group_id', groupId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(CHAT_LIMITS.resyncMax);
  if (error) throw error;
  return parseRows(data);
}

export type OutgoingMessage = {
  id: string;
  groupId: string;
  senderId: string;
  body: string;
  /** 답장 대상(CHAT-R19). 같은 방의 것인지는 DB 트리거가 판정한다 */
  reply?: ReplyTarget;
};

/**
 * 텍스트 메시지 저장(CHAT-R1, R2, R19). created_at은 DB가 정한다. 저장된 행을 돌려준다.
 * 같은 id가 이미 있으면(다시 보내기 전에 실제로는 저장됨) null — 저장 성공으로 본다.
 */
export async function sendMessage(client: SupabaseClient, m: OutgoingMessage): Promise<ChatMessage | null> {
  const { data, error } = await client
    .from('messages')
    .insert({
      id: m.id,
      group_id: m.groupId,
      sender_id: m.senderId,
      type: 'text',
      body: m.body,
      ...replyColumns(m.reply),
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) {
    if (isAlreadySaved(error)) return null;
    throw error;
  }
  return parseMessageRow(data);
}

export type OutgoingImage = { id: string; groupId: string; senderId: string; imagePath: string };

/**
 * 사진 메시지 저장(CHAT-R5). image_path는 '{group_id}/{id}.jpg'여야 한다(DB 정책이 강제).
 * 같은 id가 이미 있으면 null — 저장 성공으로 본다(CHAT-R2와 같다).
 */
export async function sendImageMessage(client: SupabaseClient, m: OutgoingImage): Promise<ChatMessage | null> {
  const { data, error } = await client
    .from('messages')
    .insert({ id: m.id, group_id: m.groupId, sender_id: m.senderId, type: 'image', image_path: m.imagePath })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) {
    if (isAlreadySaved(error)) return null;
    throw error;
  }
  return parseMessageRow(data);
}

/** Storage 오류가 '이미 있는 파일'(409)인가. 앞 요청의 올리기가 실제로는 끝났는데 응답만 잃은 경우다 */
function isDuplicateObject(error: unknown): boolean {
  const e = error as { statusCode?: unknown; status?: unknown };
  return e.statusCode === '409' || e.status === 409;
}

/**
 * 사진 올리기(CHAT-R5). 덮어쓰기(upsert)는 하지 않는다(update 정책 없음).
 * 같은 경로가 이미 있으면 앞서 올린 것으로 보고 성공으로 친다(경로의 id는 기기에서 만든 메시지 id).
 */
export async function uploadChatImage(client: SupabaseClient, path: string, bytes: ArrayBuffer): Promise<void> {
  const { error } = await client.storage
    .from(CHAT_IMAGE.bucket)
    .upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (error && !isDuplicateObject(error)) throw error;
}

/** 사진의 서명 URL(CHAT-R5, 서명 URL로만 보여 준다). 파일이 없으면 null */
export async function fetchChatImageUrl(client: SupabaseClient, path: string): Promise<string | null> {
  const map = await createSignedUrlMap(client, CHAT_IMAGE.bucket, [path]);
  return map[path] ?? null;
}

async function rpc(client: SupabaseClient, name: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data;
}

export async function markRead(client: SupabaseClient, groupId: string): Promise<void> {
  await rpc(client, 'mark_read', { p_group_id: groupId });
}

export async function setChatMuted(client: SupabaseClient, groupId: string, muted: boolean): Promise<void> {
  await rpc(client, 'set_chat_muted', { p_group_id: groupId, p_muted: muted });
}

const unreadRowsSchema = z.array(z.object({ group_id: z.string(), unread: z.number() }));

/** 그룹 id → 안 읽은 수(CHAT-R12) */
export async function fetchUnreadCounts(client: SupabaseClient): Promise<Record<string, number>> {
  const rows = unreadRowsSchema.parse(await rpc(client, 'unread_counts'));
  return Object.fromEntries(rows.map((r) => [r.group_id, r.unread]));
}

/** 내 채팅 알림 끄기 상태(CHAT-R10). 멤버 행이 없으면 false. */
export async function fetchChatMuted(client: SupabaseClient, groupId: string, userId: string): Promise<boolean> {
  const { data, error } = await client
    .from('group_members')
    .select('chat_muted')
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return z.object({ chat_muted: z.boolean() }).nullable().parse(data)?.chat_muted ?? false;
}

const recordRefSchema = z.object({ challenge_id: z.string(), user_id: z.string(), day_key: z.string() });

/** 안내 메시지를 눌렀을 때 갈 경로(CHAT-R6). 기록 소식은 기록을 찾아 하루 영상으로, 못 찾으면 null. */
export async function resolveSystemRoute(client: SupabaseClient, m: ChatMessage): Promise<string | null> {
  if (m.type !== 'system') return null;
  if (m.ref_type !== 'record' || !m.ref_id) return systemMessageRoute(m);
  const { data, error } = await client
    .from('records')
    .select('challenge_id, user_id, day_key')
    .eq('id', m.ref_id)
    .maybeSingle();
  if (error) throw error;
  return systemMessageRoute(m, recordRefSchema.nullable().parse(data));
}

/**
 * 붙은 메시지 미리보기(CHAT-R19). chat_messages view에서만 읽는다(차단 표시 is_blocked_sender 포함, messages 표 직접 조회 금지).
 * RLS·신고 숨김으로 못 읽은 id는 결과에 없다.
 */
export async function fetchReplyMessages(
  client: SupabaseClient,
  groupId: string,
  ids: string[],
): Promise<ChatMessage[]> {
  if (ids.length === 0) return [];
  const { data, error } = await client.from(CHAT_VIEW).select(CHAT_VIEW_COLUMNS).eq('group_id', groupId).in('id', ids);
  if (error) throw error;
  return parseRows(data);
}

const replyRecordSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  challenge_id: z.string(),
  day_key: z.string(),
  captured_at: z.string(),
  video_path: z.string().nullable(),
  thumb_path: z.string().nullable(),
  challenges: z.object({ title: z.string() }),
});

/** records 버킷(썸네일 서명용) */
const RECORDS_BUCKET = 'records';

/**
 * 붙은 기록 미리보기(CHAT-R19). records는 RLS 조회로만 읽고(차단·신고·그룹 밖은 결과에 없음), 제목은 챌린지 기본 제목만 쓴다.
 * 썸네일은 영상이 남아 있는 기록만 서명한다(보관 기간이 지났으면 비운다).
 */
export async function fetchReplyRecords(client: SupabaseClient, ids: string[]): Promise<RecordQuote[]> {
  if (ids.length === 0) return [];
  const { data, error } = await client
    .from('records')
    .select('id, user_id, challenge_id, day_key, captured_at, video_path, thumb_path, challenges(title)')
    .in('id', ids);
  if (error) throw error;
  const rows = z.array(replyRecordSchema).parse(data);
  const thumbs = rows.flatMap((r) => (r.video_path && r.thumb_path ? [r.thumb_path] : []));
  const urls = await createSignedUrlMap(client, RECORDS_BUCKET, thumbs);
  return rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    challenge_id: r.challenge_id,
    day_key: r.day_key,
    captured_at: r.captured_at,
    title: r.challenges.title,
    thumbUrl: r.video_path && r.thumb_path ? (urls[r.thumb_path] ?? null) : null,
  }));
}

/** 챌린지가 속한 그룹(하루 영상 [답장]이 그 그룹 채팅을 연다). 볼 수 없으면 null */
export async function fetchChallengeGroupId(client: SupabaseClient, challengeId: string): Promise<string | null> {
  const { data, error } = await client.from('challenges').select('group_id').eq('id', challengeId).maybeSingle();
  if (error) throw error;
  return z.object({ group_id: z.string() }).nullable().parse(data)?.group_id ?? null;
}

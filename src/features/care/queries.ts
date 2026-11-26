import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { CareRpcError } from './errors';
import type { SendCareInput } from './schema';
import { careStrings } from './strings';
import type { CareListRow, CareReminder } from './types';

// 챙겨주기 읽기·쓰기(설계 07 "데이터"). 읽기는 RLS가 보호자·받는 사람만 통과시킨다(CARE-R7).
// 쓰기는 RPC로만 한다(care_reminders·care_stops에 직접 insert·update·delete하지 않는다).
// 앱은 push_tokens와 남의 profiles를 읽지 않는다. 닉네임은 public_profiles에서 읽는다.

// 닉네임을 볼 수 없을 때의 대체 이름(DB nickname_of()와 같다).
const UNKNOWN_NICKNAME = careStrings.common.unknownName;

const status = z.enum(['sending', 'acknowledged', 'missed', 'canceled']);

const listRowSchema = z.object({
  reminder_id: z.string(),
  role: z.enum(['sent', 'received']),
  sender_id: z.string(),
  receiver_id: z.string(),
  sender_nickname: z.string(),
  receiver_nickname: z.string(),
  message: z.string(),
  emoji: z.string().nullable(),
  repeat_interval_min: z.number(),
  max_repeats: z.number(),
  sent_count: z.number(),
  status,
  created_at: z.string(),
  acknowledged_at: z.string().nullable(),
});

const reminderRowSchema = z.object({
  id: z.string(),
  group_id: z.string(),
  sender_id: z.string(),
  receiver_id: z.string(),
  message: z.string(),
  emoji: z.string().nullable(),
  repeat_interval_min: z.number(),
  max_repeats: z.number(),
  sent_count: z.number(),
  status,
  created_at: z.string(),
  acknowledged_at: z.string().nullable(),
});

const profileRowsSchema = z.array(z.object({ id: z.string(), nickname: z.string().nullable() }));

const sendResultSchema = z
  .array(z.object({ reminder_id: z.string(), may_not_receive: z.boolean() }))
  .min(1)
  .transform((rows) => ({ reminderId: rows[0]!.reminder_id, mayNotReceive: rows[0]!.may_not_receive }));

export type SendCareResult = z.output<typeof sendResultSchema>;

async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new CareRpcError(error.message);
  return data;
}

/** 이 그룹에서 내가 보냈거나 받은 챙겨주기(최근 것부터, CARE-R7). */
export async function fetchCareList(client: SupabaseClient, groupId: string): Promise<CareListRow[]> {
  return z.array(listRowSchema).parse(await rpc(client, 'care_list', { p_group_id: groupId }));
}

/** 챙겨주기 한 건. 보호자·받는 사람이 아니면(RLS) 또는 없으면 null. 역할은 myId로 정한다. */
export async function fetchCareReminder(
  client: SupabaseClient,
  reminderId: string,
  myId: string,
): Promise<CareReminder | null> {
  const { data, error } = await client
    .from('care_reminders')
    .select(
      'id, group_id, sender_id, receiver_id, message, emoji, repeat_interval_min, max_repeats, sent_count, status, created_at, acknowledged_at',
    )
    .eq('id', reminderId)
    .maybeSingle();
  if (error) throw error;
  if (data === null) return null;
  const r = reminderRowSchema.parse(data);
  const profiles = await client.from('public_profiles').select('id, nickname').in('id', [r.sender_id, r.receiver_id]);
  if (profiles.error) throw profiles.error;
  const names = new Map(profileRowsSchema.parse(profiles.data).map((p) => [p.id, p.nickname]));
  const nickname = (id: string) => names.get(id) ?? UNKNOWN_NICKNAME;
  return {
    reminder_id: r.id,
    group_id: r.group_id,
    role: r.sender_id === myId ? 'sent' : 'received',
    sender_id: r.sender_id,
    receiver_id: r.receiver_id,
    sender_nickname: nickname(r.sender_id),
    receiver_nickname: nickname(r.receiver_id),
    message: r.message,
    emoji: r.emoji,
    repeat_interval_min: r.repeat_interval_min,
    max_repeats: r.max_repeats,
    sent_count: r.sent_count,
    status: r.status,
    created_at: r.created_at,
    acknowledged_at: r.acknowledged_at,
  };
}

/** 내가 이 그룹에서 이 보호자의 챙겨주기를 그만 받는 중인지(RLS로 내 receiver 행만 보인다, CARE-R9, R17). */
export async function fetchCareStopped(client: SupabaseClient, groupId: string, senderId: string): Promise<boolean> {
  const { data, error } = await client
    .from('care_stops')
    .select('sender_id')
    .eq('group_id', groupId)
    .eq('sender_id', senderId)
    .limit(1);
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

/** 받는 사람이 알림을 받을 수 있어 보이는지(CARE-R13). */
export async function fetchReceiverReachable(
  client: SupabaseClient,
  groupId: string,
  receiverId: string,
): Promise<boolean> {
  return z
    .boolean()
    .parse(await rpc(client, 'care_receiver_reachable', { p_group_id: groupId, p_receiver_id: receiverId }));
}

/** 보내기(CARE-R1). mayNotReceive는 CARE-R13 판정이다. */
export async function sendCare(client: SupabaseClient, groupId: string, input: SendCareInput): Promise<SendCareResult> {
  return sendResultSchema.parse(
    await rpc(client, 'send_care', {
      p_group_id: groupId,
      p_receiver_id: input.receiverId,
      p_message: input.message,
      p_emoji: input.emoji,
      p_repeat_interval_min: input.repeatIntervalMin,
      p_max_repeats: input.maxRepeats,
    }),
  );
}

export async function acknowledgeReminder(client: SupabaseClient, reminderId: string): Promise<void> {
  await rpc(client, 'acknowledge_reminder', { p_reminder_id: reminderId });
}

export async function stopCareFrom(client: SupabaseClient, groupId: string, senderId: string): Promise<void> {
  await rpc(client, 'stop_care_from', { p_group_id: groupId, p_sender_id: senderId });
}

export async function resumeCareFrom(client: SupabaseClient, groupId: string, senderId: string): Promise<void> {
  await rpc(client, 'resume_care_from', { p_group_id: groupId, p_sender_id: senderId });
}

export async function cancelCare(client: SupabaseClient, reminderId: string): Promise<void> {
  await rpc(client, 'cancel_care', { p_reminder_id: reminderId });
}

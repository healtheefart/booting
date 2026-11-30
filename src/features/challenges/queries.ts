import type { SupabaseClient } from '@supabase/supabase-js';

import { currentDayKey } from '@/src/lib/day-key';

import { parseChallengeDetail, type ChallengeDetail } from './detail';
import { RpcError } from './errors';
import { createChallengeSchema } from './create-schema';
import type { ChallengePayload } from './form-builder/draft';

// 읽기는 RLS가 같은 그룹 멤버만 통과시킨다(CHL-R10). 오류는 던진다.
async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new RpcError(error.message);
  return data;
}

/** 챌린지가 없거나 볼 수 없으면 null. `now`는 테스트용. */
export async function fetchChallengeDetail(
  client: SupabaseClient,
  challengeId: string,
  userId: string,
  now: Date = new Date(),
): Promise<ChallengeDetail | null> {
  const today = currentDayKey(now);
  const [challenge, fields, me, todayRecords, mine, progress] = await Promise.all([
    client
      .from('challenges')
      .select(
        'id, group_id, type, title, icon, start_date, end_date, goal_value, budget_amount, metric_field_id, record_limit, ranking_enabled',
      )
      .eq('id', challengeId)
      .maybeSingle(),
    client.from('challenge_fields').select('id, key, unit').eq('challenge_id', challengeId),
    client
      .from('challenge_participants')
      .select('custom_title')
      .eq('challenge_id', challengeId)
      .eq('user_id', userId)
      .maybeSingle(),
    client.from('records').select('user_id').eq('challenge_id', challengeId).eq('day_key', today),
    // 기록 제한 판정에는 오늘 기록과 가장 최근 기록이면 충분하다(하루 상한 30개).
    client
      .from('records')
      .select('id, captured_at, day_key')
      .eq('challenge_id', challengeId)
      .eq('user_id', userId)
      .order('captured_at', { ascending: false })
      .limit(60),
    rpc(client, 'challenge_progress', { p_challenge_id: challengeId }),
  ]);
  for (const r of [challenge, fields, me, todayRecords, mine]) if (r.error) throw r.error;
  if (challenge.data === null) return null;

  const ids = Array.isArray(progress) ? progress.map((p: { user_id?: unknown }) => String(p.user_id)) : [];
  let profiles: unknown = [];
  let members: unknown = [];
  if (ids.length > 0) {
    // 나간 멤버 행도 같은 그룹 멤버에게 보인다(group_members_select). "(나감)" 표시용(GRP-R16).
    const groupId = (challenge.data as { group_id: string }).group_id;
    const [profileRes, memberRes] = await Promise.all([
      client.from('public_profiles').select('id, nickname, avatar_url').in('id', ids),
      client.from('group_members').select('user_id, left_at').eq('group_id', groupId).in('user_id', ids),
    ]);
    if (profileRes.error) throw profileRes.error;
    if (memberRes.error) throw memberRes.error;
    profiles = profileRes.data;
    members = memberRes.data;
  }

  return parseChallengeDetail({
    challenge: challenge.data,
    fields: fields.data,
    me: me.data,
    progress,
    profiles,
    members,
    todayRecords: todayRecords.data,
    myRecords: mine.data,
    today,
    userId,
  });
}

/** 입력을 다시 검증하고(앞뒤 공백 정리 포함) 만든다. 검증에 실패하면 서버를 부르지 않고 던진다. */
export async function createChallenge(client: SupabaseClient, payload: ChallengePayload): Promise<string> {
  const parsed = createChallengeSchema.parse(payload);
  return String(await rpc(client, 'create_challenge', { p: parsed }));
}

export async function joinChallenge(client: SupabaseClient, challengeId: string): Promise<void> {
  await rpc(client, 'join_challenge', { p_challenge_id: challengeId });
}

export async function leaveChallenge(client: SupabaseClient, challengeId: string): Promise<void> {
  await rpc(client, 'leave_challenge', { p_challenge_id: challengeId });
}

/** 내 제목 정하기. null이면 지운다. */
export async function setCustomTitle(client: SupabaseClient, challengeId: string, title: string | null): Promise<void> {
  try {
    await rpc(client, 'set_custom_title', { p_challenge_id: challengeId, p_title: title });
  } catch (e) {
    // 이 RPC의 invalid_challenge는 제목 길이 오류다. 만들기 문구가 아니라 내 제목 문구로 보여 준다.
    if (e instanceof RpcError && e.code === 'invalid_challenge') throw new RpcError('invalid_custom_title');
    throw e;
  }
}

/** 수정할 수 있는 값만 보낸다(title, end_date, goal_value, budget_amount, ranking_enabled). 서버가 다시 검사한다(CHL-R11, R15). */
export async function updateChallenge(
  client: SupabaseClient,
  challengeId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await rpc(client, 'update_challenge', { p_challenge_id: challengeId, p_patch: patch });
}

/** 챌린지와 모든 기록·영상을 지운다(CHL-R12) */
export async function deleteChallenge(client: SupabaseClient, challengeId: string): Promise<void> {
  await rpc(client, 'delete_challenge', { p_challenge_id: challengeId });
}

/** 내가 이 챌린지를 고치거나 지울 수 있는가(만든 사람·방장). 수정 버튼을 보일지 정할 때만 쓴다. 서버가 다시 확인한다. */
export async function canManageChallenge(client: SupabaseClient, challengeId: string): Promise<boolean> {
  return (await rpc(client, 'can_manage_challenge', { p_challenge_id: challengeId })) === true;
}

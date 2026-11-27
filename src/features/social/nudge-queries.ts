import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { nudgeErrorMessage, type NudgeTarget } from './nudge';

// 찌르기 읽기·쓰기(SOC-R3, R10). 대상 판정·1시간 제한은 DB(send_nudge)가 한다(core-beliefs 7).

/** send_nudge가 돌려준 P0001 오류. code는 message, detail은 남은 초(nudge_cooldown일 때) */
export class NudgeError extends Error {
  readonly code: string;
  readonly detail: string | null;
  constructor(code: string, detail: string | null) {
    super(code);
    this.name = 'NudgeError';
    this.code = code;
    this.detail = detail;
  }
}

const targetRowsSchema = z.array(
  z.object({ user_id: z.string(), recorded_today: z.boolean(), cooldown_until: z.string().nullable() }),
);

/** 사용자 id → 찌르기 상태. 나를 뺀 현재 참여자만 온다. */
export async function fetchNudgeTargets(
  client: SupabaseClient,
  challengeId: string,
): Promise<Record<string, NudgeTarget>> {
  const { data, error } = await client.rpc('nudge_targets', { p_challenge_id: challengeId });
  if (error) throw error;
  return Object.fromEntries(
    targetRowsSchema
      .parse(data)
      .map((r) => [r.user_id, { recorded_today: r.recorded_today, cooldown_until: r.cooldown_until }]),
  );
}

export async function sendNudge(client: SupabaseClient, challengeId: string, toUserId: string): Promise<void> {
  const { error } = await client.rpc('send_nudge', { p_challenge_id: challengeId, p_to_user_id: toUserId });
  if (error) {
    const e = error as { message?: string; details?: string | null };
    throw new NudgeError(e.message ?? '', e.details ?? null);
  }
}

/** 찌르기 실패 문구. 오류 코드가 없으면(네트워크 등) 다시 시도 안내. */
export function nudgeFailureMessage(e: unknown): string {
  return e instanceof NudgeError ? nudgeErrorMessage(e.code, e.detail) : nudgeErrorMessage('');
}

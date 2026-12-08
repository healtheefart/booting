import { z } from 'zod';

import { PUSH_DEFAULT_ACTION } from '@/src/lib/push/route';

import { alarmStrings as s } from './strings';

// 챌린지 알림 푸시 응답(CHL-R22). data는 DB(challenge_alarm_push)가 push_outbox에 넣는 모양이다.
// src/lib/push의 일반 처리(parsePushData)는 이 data를 모르므로 이동하지 않고, 여기서 따로 처리한다.

export const CHALLENGE_ALARM_CATEGORY = 'challenge_alarm';
export const ALARM_RECORD_ACTION = 'record';
export const ALARM_DISMISS_ACTION = 'dismiss';

/** 알림 버튼 카테고리. id는 DB가 push_outbox.category_id에 넣는 값과 같다. [무시]는 앱을 열지 않는다 */
export const challengeAlarmCategory = {
  id: CHALLENGE_ALARM_CATEGORY,
  actions: [
    { identifier: ALARM_RECORD_ACTION, buttonTitle: s.actions.record, options: { opensAppToForeground: true } },
    { identifier: ALARM_DISMISS_ACTION, buttonTitle: s.actions.dismiss, options: { opensAppToForeground: false } },
  ],
};

const dataSchema = z.object({
  kind: z.literal('challenge_alarm'),
  runId: z.string().uuid(),
  challengeId: z.string().uuid(),
  groupId: z.string().uuid(),
});

export type ChallengeAlarmData = z.infer<typeof dataSchema>;

export function parseChallengeAlarmData(raw: unknown): ChallengeAlarmData | null {
  const r = dataSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export type ChallengeAlarmAction = { type: 'open'; href: string } | { type: 'dismiss'; runId: string };

/**
 * 알림 응답이 할 일. [기록하기]와 본문 탭은 지금 기록할 수 있으면 촬영 화면, 아니면 챌린지 탭(ADR-0024).
 * [무시]는 그 회차 무시. 챌린지 알림이 아니거나 모르는 버튼이면 null.
 */
export function challengeAlarmResponse(resp: {
  actionIdentifier: string;
  data: unknown;
  canRecord: boolean;
}): ChallengeAlarmAction | null {
  const d = parseChallengeAlarmData(resp.data);
  if (!d) return null;
  if (resp.actionIdentifier === ALARM_DISMISS_ACTION) return { type: 'dismiss', runId: d.runId };
  if (resp.actionIdentifier === ALARM_RECORD_ACTION || resp.actionIdentifier === PUSH_DEFAULT_ACTION) {
    return { type: 'open', href: resp.canRecord ? `/record/${d.challengeId}` : '/' };
  }
  return null;
}

/**
 * 알림 응답 처리. 챌린지 알림이 아니면 false.
 * 기록 가능 여부는 [기록하기]·본문 탭일 때만 묻고, 묻다가 실패하면 기록할 수 없는 것으로 본다(챌린지 탭).
 */
export async function handleChallengeAlarmResponse(
  resp: { actionIdentifier: string; data: unknown },
  deps: {
    canRecord(challengeId: string): Promise<boolean>;
    navigate(href: string): void;
    dismiss(runId: string): Promise<void>;
  },
): Promise<boolean> {
  const d = parseChallengeAlarmData(resp.data);
  if (!d) return false;
  const opens = resp.actionIdentifier === ALARM_RECORD_ACTION || resp.actionIdentifier === PUSH_DEFAULT_ACTION;
  const canRecord = opens ? await deps.canRecord(d.challengeId).catch(() => false) : false;
  const action = challengeAlarmResponse({ ...resp, canRecord });
  if (!action) return true;
  if (action.type === 'open') deps.navigate(action.href);
  else await deps.dismiss(action.runId);
  return true;
}

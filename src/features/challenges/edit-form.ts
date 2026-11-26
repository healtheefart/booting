import { addDays } from '@/src/lib/day-key';

import { CREATE_MESSAGES } from './create-schema';
import { challengeStrings } from './strings';
import type { ChallengeType } from './types';

// 챌린지 수정 폼(CHL-R11, R15). 고칠 수 있는 것은 제목·종료일·목표(예산)·랭킹뿐이다.
// 종료일은 만들 때처럼 "기간(일)"로 정한다. 같은 규칙을 DB(update_challenge)가 다시 검사한다.

export const EDIT_MAX_DAYS = 365;

export type EditDraft = { title: string; days: number; goal: string; ranking: boolean };

export type EditPatch = {
  title: string;
  end_date: string;
  ranking_enabled: boolean;
  goal_value?: number;
  budget_amount?: number;
};

type Source = {
  type: ChallengeType;
  title: string;
  startDate: string;
  endDate: string;
  goalValue: number | null;
  budgetAmount: number | null;
  rankingEnabled: boolean;
};

const dayMs = (dayKey: string): number => Date.parse(`${dayKey}T00:00:00Z`);

/** 시작일부터 종료일까지 며칠인지(시작일 포함) */
export function periodDays(startDate: string, endDate: string): number {
  return Math.round((dayMs(endDate) - dayMs(startDate)) / 86_400_000) + 1;
}

export function editDraftOf(c: Source): EditDraft {
  const goal = c.type === 'budget' ? c.budgetAmount : c.goalValue;
  return {
    title: c.title,
    days: periodDays(c.startDate, c.endDate),
    goal: goal === null ? '' : String(goal),
    ranking: c.rankingEnabled,
  };
}

/** 서버에 보낼 patch. 틀리면 알려 줄 문구. */
export function toEditPatch(
  type: ChallengeType,
  startDate: string,
  d: EditDraft,
): { ok: true; patch: EditPatch } | { ok: false; message: string } {
  const title = d.title.trim();
  const length = [...title].length;
  if (length === 0) return { ok: false, message: CREATE_MESSAGES.title };
  if (length > 20) return { ok: false, message: CREATE_MESSAGES.titleLength };
  if (!Number.isInteger(d.days) || d.days < 1 || d.days > EDIT_MAX_DAYS) {
    return { ok: false, message: challengeStrings.wizard.errors.days };
  }
  const goal = d.goal.trim() === '' ? NaN : Number(d.goal.trim());
  if (type === 'proof' && !(Number.isInteger(goal) && goal >= 1)) {
    return { ok: false, message: CREATE_MESSAGES.proofGoal };
  }
  const positive = Number.isFinite(goal) && goal > 0;
  if (type === 'budget' && !positive) return { ok: false, message: CREATE_MESSAGES.budgetAmount };
  if (type === 'accumulate' && !positive) return { ok: false, message: CREATE_MESSAGES.accumulateGoal };
  const patch: EditPatch = { title, end_date: addDays(startDate, d.days - 1), ranking_enabled: d.ranking };
  if (type === 'budget') patch.budget_amount = goal;
  else patch.goal_value = goal;
  return { ok: true, patch };
}

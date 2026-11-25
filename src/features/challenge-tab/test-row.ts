import type { ChallengeCardRow } from './types';

/** 테스트용 카드 행. 기본은 진행 중인 인증형, 오늘 기록 없음. */
export function cardRow(p: Partial<ChallengeCardRow> = {}): ChallengeCardRow {
  return {
    challenge_id: 'c',
    group_id: 'g',
    group_name: '우리 가족',
    type: 'proof',
    title: '헬스',
    custom_title: null,
    icon: null,
    start_date: '2026-11-01',
    end_date: '2026-12-31',
    goal_value: 20,
    budget_amount: null,
    record_limit: { mode: 'none' },
    days: 0,
    streak: 0,
    rate: 0,
    spent: null,
    remaining: null,
    total: null,
    today_count: 0,
    today_amount: null,
    today_records: [],
    unit: null,
    ...p,
  };
}

// 챌린지 공용 타입. DB 행 모양(04-challenges 설계)을 따른다.

export type ChallengeType = 'proof' | 'budget' | 'accumulate';

export type FieldKind = 'number' | 'text' | 'select' | 'boolean';

/** `challenge_fields` 행(필요한 컬럼만). */
export type ChallengeField = {
  key: string;
  label: string;
  kind: FieldKind;
  unit: string | null;
  options: string[] | null;
  required: boolean;
  sort_order: number;
};

/** `challenges.record_limit` jsonb */
export type RecordLimit =
  { mode: 'none'; value?: null } | { mode: 'per_day'; value: number } | { mode: 'interval'; value: number };

/** 기록 제한 계산에 쓰는 내 기록(`my_challenge_cards.today_records` 항목과 같은 모양). */
/** 내 기록의 촬영 시각과 day_key. `id`는 서버 기록과 대기열 기록이 겹칠 때 한 번만 세는 데 쓴다. */
export type MyRecordTime = { id?: string; captured_at: string; day_key: string };

/** 진행률 행(`challenge_progress`, `my_challenge_cards`의 진행률 컬럼). rate는 0~1 비율. */
export type ProgressRow = {
  rate: number | null;
  remaining: number | null;
  total: number | null;
  goal_value?: number | null;
  unit?: string | null;
};

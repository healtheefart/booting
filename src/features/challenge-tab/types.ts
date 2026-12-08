import type { ChallengeType, MyRecordTime, RecordLimit } from '@/src/features/challenges';

/** RPC `my_challenge_cards()` 행(M1 계획 Task 9 Interfaces). 쿼리 키 `['challenge-tab','cards']`. */
export type ChallengeCardRow = {
  challenge_id: string;
  group_id: string;
  /** 1대1 방은 null. 화면은 방 이름 표로 채운다(GRP-R24) */
  group_name: string | null;
  type: ChallengeType;
  title: string;
  custom_title: string | null;
  icon: string | null;
  start_date: string;
  end_date: string;
  goal_value: number | null;
  budget_amount: number | null;
  record_limit: RecordLimit;
  days: number;
  streak: number;
  rate: number | null;
  spent: number | null;
  remaining: number | null;
  total: number | null;
  today_count: number;
  today_amount: number | null;
  /** 오늘 내 기록의 촬영 시각과 day_key(`nextRecordAt` 입력) */
  today_records: MyRecordTime[];
  /** 집계 항목 단위(예: 'km'). 집계 항목이나 단위가 없으면 null(#59) */
  unit: string | null;
};

export type CardFilter = 'all' | ChallengeType;

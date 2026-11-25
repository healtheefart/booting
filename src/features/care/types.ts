import type { CareStatus } from './format';

// care_list(p_group_id, p_limit) 반환 행(계획 Task 4). Task 8에서 생성 타입으로 교체한다.
export type CareListRow = {
  reminder_id: string;
  role: 'sent' | 'received';
  sender_id: string;
  receiver_id: string;
  sender_nickname: string;
  receiver_nickname: string;
  message: string;
  emoji: string | null;
  repeat_interval_min: number;
  max_repeats: number;
  sent_count: number;
  status: CareStatus;
  created_at: string;
  acknowledged_at: string | null;
};

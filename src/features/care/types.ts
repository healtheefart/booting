import type { InstanceStatus, ReminderStatus } from './format';

// care_list(p_group_id) 반환 행. Task 8에서 생성 타입으로 교체한다. times는 Postgres time이라 HH:mm:ss로 온다.
export type CareListRow = {
  reminder_id: string;
  role: 'sent' | 'received';
  sender_id: string;
  receiver_id: string;
  sender_nickname: string;
  receiver_nickname: string;
  days: number[];
  times: string[];
  repeat_interval_min: number;
  max_repeats: number;
  message: string;
  status: ReminderStatus;
  enabled: boolean;
  today: { instance_id: string; scheduled_at: string; sent_count: number; status: InstanceStatus }[];
  may_not_receive: boolean | null;
};

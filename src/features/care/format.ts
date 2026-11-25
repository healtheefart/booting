// 챙겨주기 화면에 보여 줄 문구(CARE-R2, R8, R10).

export const EVERY_DAY: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'] as const; // 1=월 ... 7=일

// HH:mm 또는 Postgres time(HH:mm:ss)을 받아 HH:mm으로 맞춘다.
const hhmm = (t: string): string => t.slice(0, 5);

export function formatSchedule(days: readonly number[], times: readonly string[]): string {
  const uniqueDays = [...new Set(days)].sort((a, b) => a - b);
  const dayText = uniqueDays.length === 7 ? '매일' : uniqueDays.map((d) => DAY_NAMES[d - 1] ?? '').join('·');
  const timeText = times.map(hhmm).sort().join(', ');
  return `${dayText} ${timeText}`;
}

export type ReminderStatus = 'pending' | 'active' | 'declined' | 'stopped_by_receiver' | 'ended';
export type InstanceStatus = 'pending' | 'sending' | 'acknowledged' | 'missed' | 'canceled';

const REMINDER_LABELS: Record<ReminderStatus, string> = {
  pending: '수락 대기',
  active: '진행 중',
  declined: '거절됨',
  stopped_by_receiver: '그만 받음',
  ended: '종료',
};

export function reminderStatusLabel(status: ReminderStatus): string {
  return REMINDER_LABELS[status];
}

export function instanceStatusLabel(i: { status: InstanceStatus; sent_count: number }, maxRepeats: number): string {
  switch (i.status) {
    case 'pending':
      return '대기';
    case 'sending':
      return `발송 ${i.sent_count}/${maxRepeats}`;
    case 'acknowledged':
      return '확인';
    case 'missed':
      return '미확인';
    case 'canceled':
      return '취소';
  }
}

export function formatRequestSummary(r: {
  sender_nickname: string;
  message: string;
  days: readonly number[];
  times: readonly string[];
  repeat_interval_min: number;
  max_repeats: number;
}): { from: string; message: string; schedule: string; repeat: string } {
  return {
    from: r.sender_nickname,
    message: r.message,
    schedule: formatSchedule(r.days, r.times),
    repeat: `${r.repeat_interval_min}분마다 최대 ${r.max_repeats}번`,
  };
}

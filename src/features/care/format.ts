// 챙겨주기 화면에 보여 줄 문구(CARE-R3, R15). 일정 말(요일·시각·매일)은 쓰지 않는다(ADR-0021).

export type CareStatus = 'sending' | 'acknowledged' | 'missed' | 'canceled';

// 푸시 본문과 같은 모양: 이모지가 있으면 메시지 앞에 한 칸 띄워 붙인다.
export function formatCareMessage(message: string, emoji: string | null): string {
  return emoji ? `${emoji} ${message}` : message;
}

// maxRepeats는 첫 알림을 포함한 총 횟수다(CARE-R3).
export function formatRepeat(intervalMin: number, maxRepeats: number): string {
  if (maxRepeats <= 1) return '한 번만 보내요';
  return `확인할 때까지 ${intervalMin}분마다, 모두 ${maxRepeats}번`;
}

export function careStatusLabel(r: { status: CareStatus; sent_count: number; max_repeats: number }): string {
  switch (r.status) {
    case 'sending':
      return `다시 알리는 중 ${r.sent_count}/${r.max_repeats}`;
    case 'acknowledged':
      return '확인';
    case 'missed':
      return '미확인';
    case 'canceled':
      return '멈춤';
  }
}

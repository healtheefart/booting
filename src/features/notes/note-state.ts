// 받는 사람별 쪽지 상태(CHAT-R16, NOTE-R7). 실제 답장 거부는 DB가 만료 시각으로 판정한다. 이것은 표시용이다.
export type NoteState = 'waiting' | 'replied' | 'expired';

export function noteState(recipient: { repliedAt: string | null; expiresAt: string }, now: Date): NoteState {
  if (recipient.repliedAt !== null) return 'replied';
  return now.getTime() < Date.parse(recipient.expiresAt) ? 'waiting' : 'expired';
}

import type { ChatMessage } from './message-cache';
import { chatStrings as s } from './strings';

// 말풍선 아래 상태 표시와 버튼 판정(CHAT-R2, R5).
// 보내지 못한 메시지는 [다시 보내기]·[삭제]. 2MB를 넘어 보낼 수 없는 사진(tooLarge)은 안내 한 줄과 [삭제]만(#195).
export type BubbleState = {
  /** 시각 대신 보여 줄 상태(보내는 중·보내지 못했어요). 없으면 시각 */
  status: string | null;
  /** 말풍선 아래 안내 한 줄 */
  notice: string | null;
  canResend: boolean;
  canRemove: boolean;
};

export function bubbleState(m: ChatMessage): BubbleState {
  if (m.status === 'pending') return { status: s.pending, notice: null, canResend: false, canRemove: false };
  if (m.status === 'failed') {
    const tooLarge = m.tooLarge === true;
    return { status: s.failed, notice: tooLarge ? s.photoTooLarge : null, canResend: !tooLarge, canRemove: true };
  }
  return { status: null, notice: null, canResend: false, canRemove: false };
}

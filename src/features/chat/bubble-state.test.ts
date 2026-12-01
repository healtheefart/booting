import { bubbleState } from './bubble-state';
import type { ChatMessage } from './message-cache';
import { chatStrings as s } from './strings';

const base: ChatMessage = {
  id: 'm1',
  group_id: 'g1',
  sender_id: 'u1',
  type: 'image',
  body: null,
  ref_type: null,
  ref_id: null,
  created_at: '2026-11-26T00:00:00Z',
};

describe('bubbleState', () => {
  it('CHAT-R5: 너무 큰 사진은 안내 문구와 삭제만 보이고 다시 보내기는 없음', () => {
    expect(s.photoTooLarge).toBe('사진이 너무 커서 보낼 수 없어요');
    expect(bubbleState({ ...base, status: 'failed', tooLarge: true })).toEqual({
      status: s.failed,
      notice: s.photoTooLarge,
      canResend: false,
      canRemove: true,
    });
  });

  it('CHAT-R2: 일반 실패는 다시 보내기·삭제, 보내는 중·저장됨은 버튼 없음', () => {
    expect(bubbleState({ ...base, status: 'failed' })).toEqual({
      status: s.failed,
      notice: null,
      canResend: true,
      canRemove: true,
    });
    expect(bubbleState({ ...base, status: 'pending' })).toEqual({
      status: s.pending,
      notice: null,
      canResend: false,
      canRemove: false,
    });
    expect(bubbleState({ ...base, status: 'sent' })).toEqual({
      status: null,
      notice: null,
      canResend: false,
      canRemove: false,
    });
    expect(bubbleState(base)).toEqual({ status: null, notice: null, canResend: false, canRemove: false });
  });
});

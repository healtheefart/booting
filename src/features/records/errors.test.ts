import { REJECTED_FALLBACK_MESSAGE, STALLED_MESSAGE, rejectMessage } from './errors';

describe('rejectMessage', () => {
  it('REC-R14: 기록 제한·하루 상한 거부는 이유와 삭제 안내를 준다', () => {
    expect(rejectMessage('record_limit_reached')).toContain('기록 횟수를 넘었어요');
    expect(rejectMessage('record_limit_reached')).toContain('삭제');
    expect(rejectMessage('daily_cap_reached')).toContain('30개');
  });

  it('REC-R13: 24시간 초과와 미래 시각 문구', () => {
    expect(rejectMessage('record_too_old')).toContain('24시간');
    expect(rejectMessage('record_in_future')).toContain('기기 시각');
  });

  it('REC-R7: 입력값·참여자·기간 밖 문구', () => {
    expect(rejectMessage('invalid_values')).toContain('입력한 내용');
    expect(rejectMessage('not_participant')).toContain('참여하고 있지 않아요');
    expect(rejectMessage('challenge_not_active')).toContain('챌린지 기간');
    expect(rejectMessage('challenge_ended')).toContain('끝난 챌린지');
    expect(rejectMessage('invalid_media_path')).toContain('영상 정보');
    expect(rejectMessage('not_member')).toContain('멤버가 아니에요');
  });

  it('REC-R14: 코드가 없거나 모르면 일반 문구', () => {
    expect(rejectMessage(undefined)).toBe(REJECTED_FALLBACK_MESSAGE);
    expect(rejectMessage('something_else')).toBe(REJECTED_FALLBACK_MESSAGE);
    expect(rejectMessage('toString')).toBe(REJECTED_FALLBACK_MESSAGE);
  });

  it('REC-R14: 멈춘 기록 문구는 다시 시도와 삭제를 안내', () => {
    expect(STALLED_MESSAGE).toContain('다시 시도');
    expect(STALLED_MESSAGE).toContain('삭제');
  });
});

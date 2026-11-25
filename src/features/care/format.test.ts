import { EVERY_DAY, formatRequestSummary, formatSchedule, instanceStatusLabel, reminderStatusLabel } from './format';

describe('formatSchedule', () => {
  it('CARE-R10: 매일·요일 표시와 시각 정렬', () => {
    expect(formatSchedule(EVERY_DAY, ['21:00', '09:00'])).toBe('매일 09:00, 21:00');
    expect(formatSchedule([5, 1, 3], ['09:00'])).toBe('월·수·금 09:00');
  });
  it('CARE-R10: Postgres time(HH:mm:ss)도 HH:mm으로 보여 준다', () => {
    expect(formatSchedule([7], ['09:00:00', '08:30:00'])).toBe('일 08:30, 09:00');
  });
});

describe('상태 문구', () => {
  it('CARE-R2: 인스턴스 발송 2/3 표시', () => {
    expect(instanceStatusLabel({ status: 'sending', sent_count: 2 }, 3)).toBe('발송 2/3');
    expect(instanceStatusLabel({ status: 'pending', sent_count: 0 }, 3)).toBe('대기');
    expect(instanceStatusLabel({ status: 'acknowledged', sent_count: 1 }, 3)).toBe('확인');
    expect(instanceStatusLabel({ status: 'missed', sent_count: 3 }, 3)).toBe('미확인');
    expect(instanceStatusLabel({ status: 'canceled', sent_count: 1 }, 3)).toBe('취소');
  });
  it('CARE-R8: 챙겨주기 상태 문구', () => {
    expect(reminderStatusLabel('pending')).toBe('수락 대기');
    expect(reminderStatusLabel('active')).toBe('진행 중');
    expect(reminderStatusLabel('declined')).toBe('거절됨');
    expect(reminderStatusLabel('stopped_by_receiver')).toBe('그만 받음');
    expect(reminderStatusLabel('ended')).toBe('종료');
  });
});

describe('formatRequestSummary', () => {
  it('CARE-R8: 수락 요청 요약에 보호자 이름·문구·요일과 시각·간격과 횟수', () => {
    expect(
      formatRequestSummary({
        sender_nickname: '딸',
        message: '약 드세요',
        days: EVERY_DAY,
        times: ['09:00:00'],
        repeat_interval_min: 10,
        max_repeats: 3,
      }),
    ).toEqual({ from: '딸', message: '약 드세요', schedule: '매일 09:00', repeat: '10분마다 최대 3번' });
  });
});

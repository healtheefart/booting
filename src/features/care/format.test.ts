import { careStatusLabel, formatCareMessage, formatRepeat } from './format';

// 일회성 챙겨주기 문구에는 일정 말(요일·시각·매일)을 쓰지 않는다(ADR-0021).
const SCHEDULE_WORDS = /요일|시각|매일/;

describe('formatCareMessage', () => {
  it('CARE-R15: 이모지가 있으면 메시지 앞에 붙임', () => {
    expect(formatCareMessage('약 드세요', '💊')).toBe('💊 약 드세요');
    expect(formatCareMessage('약 드세요', null)).toBe('약 드세요');
  });
});

describe('formatRepeat', () => {
  it('CARE-R3: 다시 알리기 요약 문구', () => {
    expect(formatRepeat(10, 3)).toBe('확인할 때까지 10분마다, 모두 3번');
    expect(formatRepeat(60, 10)).toBe('확인할 때까지 60분마다, 모두 10번');
    expect(formatRepeat(5, 1)).toBe('한 번만 보내요');
    for (const s of [formatRepeat(10, 3), formatRepeat(5, 1)]) expect(s).not.toMatch(SCHEDULE_WORDS);
  });
});

describe('careStatusLabel', () => {
  it("CARE-R3: '다시 알리는 중 2/3' 표시", () => {
    expect(careStatusLabel({ status: 'sending', sent_count: 2, max_repeats: 3 })).toBe('다시 알리는 중 2/3');
    expect(careStatusLabel({ status: 'acknowledged', sent_count: 1, max_repeats: 3 })).toBe('확인');
    expect(careStatusLabel({ status: 'missed', sent_count: 3, max_repeats: 3 })).toBe('미확인');
    expect(careStatusLabel({ status: 'canceled', sent_count: 2, max_repeats: 3 })).toBe('멈춤');
  });
});

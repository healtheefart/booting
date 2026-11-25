import { careErrorMessage } from './errors';

const FALLBACK = '잠시 후 다시 시도해 주세요';

describe('careErrorMessage', () => {
  it('CARE-R1: 오류 코드 문구는 모두 고유하고 기본 문구가 아님', () => {
    const codes = [
      'care_not_member',
      'care_self_receiver',
      'care_not_found',
      'care_not_receiver',
      'care_stopped',
      'care_closed',
    ];
    const msgs = codes.map(careErrorMessage);
    expect(new Set(msgs).size).toBe(codes.length);
    for (const m of msgs) expect(m).not.toBe(FALLBACK);
  });

  it('CARE-R9: 오류 코드 문구(그만 받음·끝남)', () => {
    expect(careErrorMessage('care_stopped')).toBe('이 사람은 챙겨주기를 그만 받기로 했어요');
    expect(careErrorMessage('care_closed')).toBe('이미 끝난 챙겨주기예요');
  });

  it('CARE-R1: 오류 코드 문구 - 모르는 코드는 기본 문구', () => {
    expect(careErrorMessage('boom')).toBe(FALLBACK);
    expect(careErrorMessage('toString')).toBe(FALLBACK);
    expect(careErrorMessage('care_not_pending')).toBe(FALLBACK);
    expect(careErrorMessage('care_instance_closed')).toBe(FALLBACK);
  });
});

import { careErrorMessage } from './errors';

const FALLBACK = '잠시 후 다시 시도해 주세요';

describe('careErrorMessage', () => {
  it('CARE-R1: 알려진 코드는 모두 고유한 문구', () => {
    const codes = [
      'care_not_member',
      'care_self_receiver',
      'care_not_found',
      'care_not_receiver',
      'care_not_pending',
      'care_not_active',
      'care_instance_closed',
    ];
    const msgs = codes.map(careErrorMessage);
    expect(new Set(msgs).size).toBe(codes.length);
    for (const m of msgs) expect(m).not.toBe(FALLBACK);
  });
  it('모르는 코드는 기본 문구', () => {
    expect(careErrorMessage('boom')).toBe(FALLBACK);
    expect(careErrorMessage('toString')).toBe(FALLBACK);
  });
});

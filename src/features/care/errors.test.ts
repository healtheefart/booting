import { CareRpcError, careErrorMessage, careErrorText, isCareError } from './errors';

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
      'care_already_sending',
      'care_not_sender',
      'care_too_soon',
      'care_daily_limit',
    ];
    const msgs = codes.map(careErrorMessage);
    expect(new Set(msgs).size).toBe(codes.length);
    for (const m of msgs) expect(m).not.toBe(FALLBACK);
  });

  it('CARE-R9: 오류 코드 문구(그만 받음·끝남)', () => {
    expect(careErrorMessage('care_stopped')).toBe('이 사람은 챙겨주기를 그만 받기로 했어요');
    expect(careErrorMessage('care_closed')).toBe('이미 끝난 챙겨주기예요');
  });

  it('CARE-R16/R18: 오류 코드 문구(다시 알리는 중·보호자만 취소)', () => {
    expect(careErrorMessage('care_already_sending')).toBe('이 사람에게 보낸 챙겨주기가 아직 다시 알리는 중이에요');
    expect(careErrorMessage('care_not_sender')).toBe('보낸 사람만 취소할 수 있어요');
  });

  it('CARE-R19: 오류 코드 문구(10분 간격)', () => {
    expect(careErrorMessage('care_too_soon')).toBe('같은 사람에게는 10분에 한 번만 보낼 수 있어요');
  });

  it('CARE-R20: 오류 코드 문구(하루 10번)', () => {
    expect(careErrorMessage('care_daily_limit')).toBe('같은 사람에게는 하루에 10번까지 보낼 수 있어요');
  });

  it('CARE-R1: 오류 코드 문구 - 모르는 코드는 기본 문구', () => {
    expect(careErrorMessage('boom')).toBe(FALLBACK);
    expect(careErrorMessage('toString')).toBe(FALLBACK);
    expect(careErrorMessage('care_not_pending')).toBe(FALLBACK);
    expect(careErrorMessage('care_instance_closed')).toBe(FALLBACK);
  });
});

describe('CareRpcError, careErrorText', () => {
  it('CARE-R1: RPC 오류 코드를 가진다', () => {
    const e = new CareRpcError('care_stopped');
    expect(e.code).toBe('care_stopped');
    expect(e).toBeInstanceOf(Error);
  });

  it('CARE-R9: RPC 오류는 코드 문구로, 그 밖의 오류는 기본 문구로 바꾼다', () => {
    expect(careErrorText(new CareRpcError('care_stopped'))).toBe('이 사람은 챙겨주기를 그만 받기로 했어요');
    expect(careErrorText(new CareRpcError('boom'))).toBe(FALLBACK);
    expect(careErrorText(new Error('network'))).toBe(FALLBACK);
    expect(careErrorText('x')).toBe(FALLBACK);
  });

  it('CARE-R16: 다시 알리는 중 오류인지 알아본다', () => {
    expect(isCareError(new CareRpcError('care_already_sending'), 'care_already_sending')).toBe(true);
    expect(isCareError(new CareRpcError('care_too_soon'), 'care_already_sending')).toBe(false);
    expect(isCareError(new Error('care_already_sending'), 'care_already_sending')).toBe(false);
  });
});

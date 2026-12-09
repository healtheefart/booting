import { RpcError, editErrorMessage, errorMessage, rpcErrorMessage, UNKNOWN_ERROR_MESSAGE } from './errors';

describe('challenges errors', () => {
  it('CHL-R1: 만들기 오류 코드를 한국어 문구로 바꾼다', () => {
    expect(rpcErrorMessage('invalid_challenge')).toContain('입력한 내용');
    expect(rpcErrorMessage('invalid_fields')).toContain('입력 항목');
    expect(rpcErrorMessage('invalid_metric')).toContain('숫자 항목');
    expect(rpcErrorMessage('not_member')).toContain('멤버');
  });

  it('CHL-R6, R17: 참여 오류 코드를 한국어 문구로 바꾼다', () => {
    expect(rpcErrorMessage('challenge_ended')).toBe('끝난 챌린지예요');
    expect(rpcErrorMessage('not_participant')).toContain('참여');
  });

  it('CHL-R13: 내 제목 저장 오류는 만들기 문구가 아니라 내 제목 문구', () => {
    expect(rpcErrorMessage('invalid_custom_title')).toContain('내 제목');
    expect(rpcErrorMessage('invalid_custom_title')).not.toBe(rpcErrorMessage('invalid_challenge'));
  });

  it('CHL-R11, R12: 권한·수정 불가 항목 오류 문구', () => {
    expect(rpcErrorMessage('not_allowed')).toContain('만든 사람');
    expect(rpcErrorMessage('invalid_patch')).toContain('고칠 수 없는');
  });

  it('CHL-R24: 참여 상한 오류 문구', () => {
    expect(rpcErrorMessage('challenge_participation_limit')).toBe(
      '참여 중인 챌린지가 5개라 더 참여할 수 없어요. 하나를 끝내거나 참여를 취소해 주세요',
    );
  });

  it('CHL-R25: 지난 종료일로 만들기 오류 문구', () => {
    expect(rpcErrorMessage('challenge_end_in_past')).toBe('끝나는 날은 오늘이나 그 뒤로 정해 주세요');
  });

  it('CHL-R25: 종료일 바꾸기 화면에서 끝난 챌린지 오류는 기간을 늘릴 수 없다고 알린다', () => {
    expect(editErrorMessage(new RpcError('challenge_ended'))).toBe('끝난 챌린지는 기간을 늘릴 수 없어요');
    // 다른 코드는 공용 문구 그대로
    expect(editErrorMessage(new RpcError('not_allowed'))).toBe(rpcErrorMessage('not_allowed'));
    expect(editErrorMessage(new Error('x'))).toBe(UNKNOWN_ERROR_MESSAGE);
    // 참여하기 등 다른 화면의 문구는 바뀌지 않는다
    expect(errorMessage(new RpcError('challenge_ended'))).toBe('끝난 챌린지예요');
  });

  it('모르는 코드는 일반 문구, 프로토타입 키도 안전하다', () => {
    expect(rpcErrorMessage('nope')).toBe(UNKNOWN_ERROR_MESSAGE);
    expect(rpcErrorMessage('toString')).toBe(UNKNOWN_ERROR_MESSAGE);
  });

  it('RpcError만 코드로 바꾸고 나머지는 일반 문구', () => {
    expect(errorMessage(new RpcError('challenge_ended'))).toBe('끝난 챌린지예요');
    expect(errorMessage(new Error('x'))).toBe(UNKNOWN_ERROR_MESSAGE);
    expect(new RpcError('a').code).toBe('a');
  });
});

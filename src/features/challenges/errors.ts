// 챌린지 RPC 오류 코드(P0001 message)를 한국어 문구로 바꾼다(CHL-R1, R6, R13, R17).
const MESSAGES: Record<string, string> = {
  invalid_challenge: '입력한 내용을 다시 확인해 주세요. 제목은 1~20자, 기간과 목표를 알맞게 정해야 해요',
  invalid_fields: '입력 항목을 다시 확인해 주세요. 항목은 5개까지, 이름은 1~20자예요',
  invalid_metric: '합산할 숫자 항목을 하나 골라 주세요. 꼭 입력해야 하는 숫자 항목이어야 해요',
  not_member: '이 그룹의 멤버가 아니에요',
  challenge_ended: '끝난 챌린지예요',
  not_participant: '이 챌린지에 참여하고 있지 않아요',
  not_authenticated: '다시 로그인해 주세요',
};

export const UNKNOWN_ERROR_MESSAGE = '잠시 후 다시 시도해 주세요';

export function rpcErrorMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(MESSAGES, code) ? (MESSAGES[code] as string) : UNKNOWN_ERROR_MESSAGE;
}

/** RPC가 던진 P0001 오류. message가 곧 오류 코드다. */
export class RpcError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'RpcError';
    this.code = code;
  }
}

/** 어떤 오류든 화면에 보여 줄 한국어 문구로 바꾼다. */
export function errorMessage(e: unknown): string {
  return e instanceof RpcError ? rpcErrorMessage(e.code) : UNKNOWN_ERROR_MESSAGE;
}

import { challengeStrings } from './strings';

// 챌린지 RPC 오류 코드(P0001 message)를 한국어 문구로 바꾼다(CHL-R1, R6, R13, R17). 문구는 strings.ts에 있다.
const MESSAGES = challengeStrings.errors;

export const UNKNOWN_ERROR_MESSAGE = MESSAGES.unknown as string;

export function rpcErrorMessage(code: string): string {
  return code !== 'unknown' && Object.prototype.hasOwnProperty.call(MESSAGES, code)
    ? (MESSAGES[code] as string)
    : UNKNOWN_ERROR_MESSAGE;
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

/** 챌린지 고치기(종료일 바꾸기) 화면 오류 문구. 끝난 챌린지(challenge_ended)는 기간을 늘릴 수 없다고 알린다(CHL-R25). */
export function editErrorMessage(e: unknown): string {
  return e instanceof RpcError && e.code === 'challenge_ended' ? challengeStrings.edit.endedError : errorMessage(e);
}

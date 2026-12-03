import { ADMIN_ERROR_MESSAGES } from './admin-errors';
import { GROUP_NAME_MESSAGE } from './group-name';

// 그룹 RPC 오류 코드(P0001 message)를 한국어 문구로 바꾼다(GRP-R7, R8, R18, R20).
const MESSAGES: Record<string, string> = {
  invalid_group_name: GROUP_NAME_MESSAGE,
  group_limit_reached: '그룹은 10개까지 들어갈 수 있어요',
  not_member: '이 그룹의 멤버가 아니에요',
  invite_not_found: '초대를 찾을 수 없어요. 새 링크를 요청해 주세요',
  invite_expired: '만료된 초대예요. 새 링크를 요청해 주세요',
  group_full: '그룹 인원이 가득 찼어요. 그룹은 30명까지 들어갈 수 있어요',
  banned_from_group: '이 그룹에 들어갈 수 없어요',
  ...ADMIN_ERROR_MESSAGES,
};

export const UNKNOWN_ERROR_MESSAGE = '잠시 뒤에 다시 해 주세요.';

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

import { errorMessage } from '@/src/features/groups';

import { directStrings as s } from './strings';

// 1대1 방 거절 이유 → 문구(GRP-R21~R23, SOC-R12). RPC 오류(RpcError.code)와 PostgREST 오류(code·message)를 함께 본다.
const MESSAGES: Record<string, string> = {
  direct_blocked: s.cannotOpen,
  direct_not_shared_group: s.cannotOpen,
  direct_closed: s.closed,
  direct_not_allowed: s.notAllowed,
  invalid_room_name: s.roomNameInvalid,
};

/** 닫힌 1대1 방에 보내려다 RLS에 막힘 */
const RLS_DENIED = '42501';

function reasonOf(e: unknown): string | null {
  if (typeof e !== 'object' || e === null) return null;
  const { code, message } = e as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES, code)) return code;
  if (typeof message === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES, message)) return message;
  if (code === RLS_DENIED) return 'direct_closed';
  return null;
}

/** 1대1 방 화면에서 보여 줄 문구. 1대1 방 이유가 아니면 그룹 공용 문구 */
export function directErrorMessage(e: unknown): string {
  const reason = reasonOf(e);
  return reason ? (MESSAGES[reason] as string) : errorMessage(e);
}

/** 닫힌 1대1 방이라 보내지 못한 오류인가(GRP-R23) */
export const isDirectClosedError = (e: unknown): boolean => reasonOf(e) === 'direct_closed';

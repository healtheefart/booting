import { RpcError } from './errors';

/**
 * 열려 있던 그룹이 지워졌거나 더 이상 멤버가 아닌가(GRP-R14).
 * 그룹 조회가 0행(null)이거나 RPC가 not_member를 돌려주면 true. 네트워크 같은 다른 오류는 false.
 */
export function isGroupGone(err: unknown, data: unknown): boolean {
  if (err instanceof RpcError) return err.code === 'not_member';
  if (err) return false;
  return data === null;
}

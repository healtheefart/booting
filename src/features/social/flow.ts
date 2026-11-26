import { socialErrorMessage } from './errors';
import { applyToggle, type ReactionKind, type ReactionSummary } from './reactions';

const CODES = ['invalid_target', 'not_member', 'invalid_reaction', 'invalid_comment', 'not_author'] as const;

/** RPC 오류 메시지에 든 소셜 오류 코드를 꺼낸다. 모르는 오류(네트워크 등)는 'unknown'. */
export function rpcErrorCode(error: unknown): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : '';
  return CODES.find((c) => message.includes(c)) ?? 'unknown';
}

export type ToggleDeps = {
  getCurrent: () => ReactionSummary[] | undefined;
  setSummary: (s: ReactionSummary[]) => void;
  call: () => Promise<void>;
  invalidate: () => void;
};

export type ToggleResult = { ok: true } | { ok: false; message: string };

/**
 * 낙관적 토글(SOC-R1): 화면에 바로 반영 → 서버 호출 → 실패하면 같은 종류를 한 번 더 토글해 되돌리고 문구를 돌려준다.
 * 되돌릴 때 저장해 둔 이전 값을 덮어쓰지 않고 다시 토글하므로, 그사이 다른 종류를 누른 것은 유지된다.
 */
export async function runOptimisticToggle(kind: ReactionKind, deps: ToggleDeps): Promise<ToggleResult> {
  const current = deps.getCurrent();
  if (current === undefined) return { ok: true };
  deps.setSummary(applyToggle(current, kind));
  try {
    await deps.call();
  } catch (e) {
    const now = deps.getCurrent();
    if (now !== undefined) deps.setSummary(applyToggle(now, kind));
    return { ok: false, message: socialErrorMessage(rpcErrorCode(e)) };
  }
  deps.invalidate();
  return { ok: true };
}

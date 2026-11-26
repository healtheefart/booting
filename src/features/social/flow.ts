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
  /** 진행 중인 다시 읽기를 취소한다(낙관적 값을 옛 서버 값이 덮지 않게) */
  cancel: () => Promise<unknown> | void;
  getCurrent: () => ReactionSummary[] | undefined;
  setSummary: (s: ReactionSummary[]) => void;
  call: () => Promise<void>;
  invalidate: () => void;
};

export type ToggleResult = { ok: true } | { ok: false; message: string };

/**
 * 낙관적 토글(SOC-R1): 진행 중인 읽기 취소 -> 화면에 바로 반영 -> 서버 호출 -> 성공·실패 모두 다시 읽기로 서버 값에 맞춘다.
 * 실패하면 같은 종류를 한 번 더 토글해 화면을 먼저 되돌리고 문구를 돌려준다. 최종 상태는 다시 읽기가 정한다.
 */
export async function runOptimisticToggle(kind: ReactionKind, deps: ToggleDeps): Promise<ToggleResult> {
  // 이미 읽은 값이 있을 때만 읽기를 취소하고 낙관적으로 반영한다. 없으면(아직 읽는 중·읽기 실패) 서버만 부르고 끝나면 다시 읽는다.
  if (deps.getCurrent() !== undefined) await deps.cancel();
  const current = deps.getCurrent();
  if (current !== undefined) deps.setSummary(applyToggle(current, kind));
  try {
    await deps.call();
  } catch (e) {
    const now = current === undefined ? undefined : deps.getCurrent();
    if (now !== undefined) deps.setSummary(applyToggle(now, kind));
    deps.invalidate();
    return { ok: false, message: socialErrorMessage(rpcErrorCode(e)) };
  }
  deps.invalidate();
  return { ok: true };
}

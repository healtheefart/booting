// 로그아웃 순서(AUTH-R9, 01-auth 설계 흐름 5).
// 대기열 정리 → 이 기기 푸시 토큰 삭제 → signOut → 쿼리 캐시 → 스토어 초기화 → 저장 토큰 지움.
// 대기열을 먼저 비우는 이유: 올리는 중인 작업이 로그아웃 뒤 다른 계정으로 올라가거나 되살아나지 않게 한다(#26).
// 토큰은 세션이 있어야 RLS delete가 되므로 signOut 전에 지운다. 토큰 삭제가 실패해도(네트워크) 로그아웃은 막지 않고,
// (사용자, 토큰)을 기기 '지울 목록'에 남겨 다음에 앱을 열 때 forget_push_token으로 다시 지운다(#103, ADR-0026).
// 네트워크가 끊겨 signOut이 실패해도 로컬 로그아웃은 끝낸다.

type SignOutResult = { error: unknown } | void;

/** 이 기기에 저장해 둔 (사용자, 토큰). `src/lib/push`의 `StoredPushToken`과 같은 모양 */
export type DevicePushToken = { userId: string; token: string };

export type LogoutDeps = {
  /** 올리는 중인 작업을 기다린 뒤 대기열과 기기 파일을 지운다(`UploadQueue.clear`) */
  clearQueue(): Promise<void>;
  /** 서버 세션까지 끊는 signOut */
  signOut(): Promise<SignOutResult>;
  /** 네트워크 없이 이 기기 세션만 지우는 signOut(`scope: 'local'`) */
  signOutLocal(): Promise<SignOutResult>;
  clearQueryCache(): void;
  resetStores(): void;
  // M2(AUTH-R9): 이 기기 푸시 토큰 정리. 화면 연결(M2 Task 14) 전까지는 없을 수 있어 선택값이다.
  /** 이 기기에 저장해 둔 (사용자, 푸시 토큰)(없으면 null) */
  deviceToken?(): Promise<DevicePushToken | null>;
  /** `push_tokens`에서 그 토큰 행을 지운다(RLS delete) */
  deleteToken?(t: string): Promise<void>;
  /** 토큰 삭제가 실패했을 때 기기 '지울 목록'에 남긴다(#103) */
  rememberToken?(e: DevicePushToken): Promise<void>;
  /** 기기에 저장해 둔 토큰을 지운다. 다음 로그인 때 다시 등록하게 한다 */
  clearStoredToken?(): Promise<void>;
  /** 로그아웃을 막지 않는 오류를 Sentry 등에 알린다(토큰 값은 넘기지 않는다) */
  report?(e: unknown): void;
};

async function bestEffort(deps: LogoutDeps, task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch (e) {
    deps.report?.(e);
  }
}

export async function performLogout(deps: LogoutDeps): Promise<void> {
  await deps.clearQueue();
  const { deviceToken, deleteToken, rememberToken, clearStoredToken } = deps;
  if (deviceToken && deleteToken) {
    let failed: DevicePushToken | null = null;
    await bestEffort(deps, async () => {
      const stored = await deviceToken();
      if (!stored) return;
      try {
        await deleteToken(stored.token);
      } catch (e) {
        failed = stored;
        throw e;
      }
    });
    if (failed && rememberToken) {
      const entry: DevicePushToken = failed;
      await bestEffort(deps, () => rememberToken(entry));
    }
  }
  let failed = false;
  try {
    const result = await deps.signOut();
    failed = !!result && result.error !== null && result.error !== undefined;
  } catch {
    failed = true;
  }
  if (failed) await deps.signOutLocal();
  deps.clearQueryCache();
  deps.resetStores();
  if (clearStoredToken) await bestEffort(deps, clearStoredToken);
}

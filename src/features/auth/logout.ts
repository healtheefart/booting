// 로그아웃 순서(AUTH-R9, 01-auth 설계 흐름 5).
// 대기열 정리 → signOut → 쿼리 캐시 → 스토어 초기화. 대기열을 먼저 비우는 이유: 올리는 중인 작업이
// 로그아웃 뒤 다른 계정으로 올라가거나 되살아나지 않게 한다. 네트워크가 끊겨 signOut이 실패해도 로컬 로그아웃은 끝낸다.

type SignOutResult = { error: unknown } | void;

export type LogoutDeps = {
  /** 올리는 중인 작업을 기다린 뒤 대기열과 기기 파일을 지운다(`UploadQueue.clear`) */
  clearQueue(): Promise<void>;
  /** 서버 세션까지 끊는 signOut */
  signOut(): Promise<SignOutResult>;
  /** 네트워크 없이 이 기기 세션만 지우는 signOut(`scope: 'local'`) */
  signOutLocal(): Promise<SignOutResult>;
  clearQueryCache(): void;
  resetStores(): void;
};

export async function performLogout(deps: LogoutDeps): Promise<void> {
  await deps.clearQueue();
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
}

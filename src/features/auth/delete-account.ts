// 앱 안 계정 삭제 흐름(SOC-R7, Apple 5.1.1(v)). 화면은 app/(modals)/settings/delete-account.tsx.
// 1. Apple 로그인 사용자면 Apple 로그인을 한 번 더 해 authorizationCode를 받는다(토큰 철회용, 결정 M5-Q1 #18).
//    사용자가 취소하면 삭제를 시작하지 않는다(다시 시도할 수 있다).
//    이 기기에서 Apple 로그인을 할 수 없으면(Android 등) 재로그인 없이 code 없이 보낸다. 서버는 철회만 건너뛴다(ADR-0027).
// 2. Edge Function delete-account를 부른다. 지울 사용자는 서버가 요청 토큰으로 정한다(본문에는 code만).
// 3. 성공하면 로그아웃 정리(세션·쿼리 캐시·업로드 대기열, AUTH-R9와 같은 순서)를 한다. 세션이 사라지면 로그인 화면으로 간다.
// 실패하면 아무것도 지우지 않은 채 error를 돌려주고 화면이 "다시 시도"를 보여 준다.

export type AppleCodeResult = { status: 'ok'; code: string } | { status: 'cancelled' } | { status: 'error' };
export type AccountDeletionResult = { status: 'deleted' } | { status: 'cancelled' } | { status: 'error' };

export type AccountDeletionDeps = {
  /** 로그인 방식(app_metadata.provider) */
  provider: string | null;
  /** 이 기기에서 Apple 로그인을 할 수 있는가(iOS) */
  appleSignInAvailable: boolean;
  appleAuthorizationCode(): Promise<AppleCodeResult>;
  /** functions.invoke('delete-account', { body }) */
  invoke(body: { authorizationCode?: string }): Promise<{ error: unknown }>;
  /** 로그아웃 정리(세션·캐시·대기열) */
  cleanup(): Promise<void>;
  /** 삭제는 끝났지만 정리에서 난 오류(토큰·경로 등 값은 넘기지 않는다) */
  report?(e: unknown): void;
};

/** expo-apple-authentication 결과에서 authorizationCode만 꺼낸다. 취소는 cancelled */
export async function readAppleAuthorizationCode(
  signIn: () => Promise<{ authorizationCode: string | null }>,
): Promise<AppleCodeResult> {
  try {
    const { authorizationCode } = await signIn();
    return authorizationCode ? { status: 'ok', code: authorizationCode } : { status: 'error' };
  } catch (e) {
    const code = typeof e === 'object' && e !== null && 'code' in e ? e.code : undefined;
    return code === 'ERR_REQUEST_CANCELED' ? { status: 'cancelled' } : { status: 'error' };
  }
}

export async function requestAccountDeletion(deps: AccountDeletionDeps): Promise<AccountDeletionResult> {
  const body: { authorizationCode?: string } = {};
  if (deps.provider === 'apple' && deps.appleSignInAvailable) {
    let apple: AppleCodeResult;
    try {
      apple = await deps.appleAuthorizationCode();
    } catch {
      return { status: 'error' };
    }
    if (apple.status !== 'ok') return { status: apple.status };
    body.authorizationCode = apple.code;
  }

  try {
    const { error } = await deps.invoke(body);
    if (error) return { status: 'error' };
  } catch {
    return { status: 'error' };
  }

  try {
    await deps.cleanup();
  } catch (e) {
    deps.report?.(e);
  }
  return { status: 'deleted' };
}

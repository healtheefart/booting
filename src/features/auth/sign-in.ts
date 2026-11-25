import { createCodeExchanger } from './code-exchange';

// 소셜 로그인 흐름(AUTH-R1, R2, 01-auth 설계 흐름 1).
// - 카카오·구글: signInWithOAuth(skipBrowserRedirect) → 인증 세션(브라우저) → 돌아온 code를 exchangeCodeForSession
// - Apple(iOS): 기기에서 받은 identity token을 signInWithIdToken
// 보안: redirectTo는 아래 상수 하나뿐이다. 호출하는 쪽이 바꿀 수 없다(Supabase Auth Redirect URLs 허용 목록과 같은 값).

export const OAUTH_REDIRECT_URL = 'booting://auth/callback';

export type OAuthProvider = 'kakao' | 'google';
export type SignInResult = { status: 'success' } | { status: 'cancelled' } | { status: 'error' };
export type CallbackResult = SignInResult | { status: 'ignored' };

export type AuthCallback =
  { kind: 'code'; code: string } | { kind: 'cancelled' } | { kind: 'error' } | { kind: 'none' };

/** 앱 콜백 주소로 들어온 URL만 해석한다. 다른 주소나 code 없는 주소는 `none`. */
export function parseAuthCallback(url: string): AuthCallback {
  if (!url.startsWith(OAUTH_REDIRECT_URL)) return { kind: 'none' };
  const rest = url.slice(OAUTH_REDIRECT_URL.length);
  if (rest !== '' && rest[0] !== '?' && rest[0] !== '#') return { kind: 'none' };
  const query = rest.startsWith('?') ? (rest.slice(1).split('#')[0] ?? '') : '';
  const params = new URLSearchParams(query);
  const error = params.get('error');
  if (error) return error === 'access_denied' ? { kind: 'cancelled' } : { kind: 'error' };
  const code = params.get('code');
  return code ? { kind: 'code', code } : { kind: 'none' };
}

export type OAuthAuthLike = {
  signInWithOAuth(args: {
    provider: OAuthProvider;
    options: { redirectTo: string; skipBrowserRedirect: boolean };
  }): Promise<{ data: { url?: string | null } | null; error: unknown }>;
  exchangeCodeForSession(code: string): Promise<{ error: unknown }>;
};

export type OAuthFlowDeps = {
  auth: OAuthAuthLike;
  /** `expo-web-browser`의 openAuthSessionAsync. 결과 type이 success일 때만 url이 있다. */
  openAuthSession(url: string, redirectUrl: string): Promise<{ type: string; url?: string }>;
};

export function createOAuthFlow(deps: OAuthFlowDeps) {
  // 브라우저 결과와 딥링크 두 곳으로 같은 code가 와도 한 번만 교환한다(AUTH-R2).
  const exchange = createCodeExchanger(async (code: string): Promise<SignInResult> => {
    try {
      const { error } = await deps.auth.exchangeCodeForSession(code);
      return error ? { status: 'error' } : { status: 'success' };
    } catch {
      return { status: 'error' };
    }
  });

  async function handleCallbackUrl(url: string): Promise<CallbackResult> {
    const parsed = parseAuthCallback(url);
    if (parsed.kind === 'cancelled') return { status: 'cancelled' };
    if (parsed.kind !== 'code') return { status: 'error' };
    return (await exchange(parsed.code)) ?? { status: 'ignored' };
  }

  async function signIn(provider: OAuthProvider): Promise<CallbackResult> {
    try {
      const { data, error } = await deps.auth.signInWithOAuth({
        provider,
        options: { redirectTo: OAUTH_REDIRECT_URL, skipBrowserRedirect: true },
      });
      if (error || !data?.url) return { status: 'error' };
      const result = await deps.openAuthSession(data.url, OAUTH_REDIRECT_URL);
      if (result.type !== 'success' || !result.url) return { status: 'cancelled' };
      return await handleCallbackUrl(result.url);
    } catch {
      return { status: 'error' };
    }
  }

  return { signIn, handleCallbackUrl };
}

export type AppleCredential = { identityToken: string | null; fullName?: string | null };

export type AppleSignInDeps = {
  auth: {
    signInWithIdToken(args: { provider: 'apple'; token: string; nonce: string }): Promise<{ error: unknown }>;
    updateUser(args: { data: { name: string } }): Promise<{ error: unknown }>;
  };
  /** `expo-apple-authentication`으로 기기에서 인증하고 identity token과 이름을 받는다. 해시한 nonce를 Apple에 넘긴다 */
  getCredential(hashedNonce: string): Promise<AppleCredential>;
  /** 로그인마다 새 nonce를 만든다. 원래 값은 Supabase에, 해시는 Apple에 간다 */
  createNonce(): Promise<AppleNonce>;
};

export type AppleNonce = { raw: string; hashed: string };

/** 재전송 공격 방지용 nonce(AUTH-R1). `randomUUID`와 `sha256`(hex)은 expo-crypto에서 주입한다 */
export async function createAppleNonce(deps: {
  randomUUID(): string;
  sha256(value: string): Promise<string>;
}): Promise<AppleNonce> {
  const raw = deps.randomUUID();
  return { raw, hashed: await deps.sha256(raw) };
}

export async function signInWithApple(deps: AppleSignInDeps): Promise<SignInResult> {
  let credential: AppleCredential;
  let nonce: AppleNonce;
  try {
    nonce = await deps.createNonce();
  } catch {
    return { status: 'error' };
  }
  try {
    credential = await deps.getCredential(nonce.hashed);
  } catch (e) {
    const code = typeof e === 'object' && e !== null && 'code' in e ? e.code : undefined;
    return code === 'ERR_REQUEST_CANCELED' ? { status: 'cancelled' } : { status: 'error' };
  }
  if (!credential.identityToken) return { status: 'error' };
  try {
    const { error } = await deps.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: nonce.raw,
    });
    if (error) return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
  // Apple은 이름을 첫 로그인 때만 준다. 온보딩 기본값(AUTH-R12)으로 쓸 수 있게 사용자 메타데이터에 남긴다.
  const name = credential.fullName?.trim();
  if (name) {
    try {
      await deps.auth.updateUser({ data: { name } });
    } catch {
      // 기본값 채우기용이라 실패해도 로그인은 성공이다. 닉네임 칸이 빈칸이 될 뿐이다.
    }
  }
  return { status: 'success' };
}

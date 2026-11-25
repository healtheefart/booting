import { OAUTH_REDIRECT_URL, createAppleNonce, createOAuthFlow, parseAuthCallback, signInWithApple } from './sign-in';

type OAuthArgs = { provider: string; options: { redirectTo: string; skipBrowserRedirect: boolean } };

function setup(
  opts: {
    oauthUrl?: string | null;
    oauthError?: unknown;
    browser?: { type: string; url?: string };
    exchangeError?: unknown;
  } = {},
) {
  const signInWithOAuth = jest.fn(async (_args: OAuthArgs) => ({
    data: { url: opts.oauthUrl === undefined ? 'https://auth.example/authorize' : opts.oauthUrl },
    error: opts.oauthError ?? null,
  }));
  const exchangeCodeForSession = jest.fn(async (_code: string) => ({ error: opts.exchangeError ?? null }));
  const openAuthSession = jest.fn(async (_url: string, _redirect: string) =>
    opts.browser ? opts.browser : { type: 'success', url: `${OAUTH_REDIRECT_URL}?code=abc` },
  );
  const flow = createOAuthFlow({ auth: { signInWithOAuth, exchangeCodeForSession }, openAuthSession });
  return { flow, signInWithOAuth, exchangeCodeForSession, openAuthSession };
}

describe('parseAuthCallback', () => {
  it('AUTH-R1: 앱 콜백 주소의 code를 꺼낸다', () => {
    expect(parseAuthCallback(`${OAUTH_REDIRECT_URL}?code=abc123`)).toEqual({ kind: 'code', code: 'abc123' });
  });

  it('AUTH-R2: access_denied는 취소로, 다른 오류는 오류로 본다', () => {
    expect(parseAuthCallback(`${OAUTH_REDIRECT_URL}?error=access_denied&error_description=x`)).toEqual({
      kind: 'cancelled',
    });
    expect(parseAuthCallback(`${OAUTH_REDIRECT_URL}?error=server_error`)).toEqual({ kind: 'error' });
  });

  it('AUTH-R1: 앱 콜백 주소가 아닌 URL이나 code가 없는 URL은 받지 않는다', () => {
    expect(parseAuthCallback('booting://invite/abcdefghijkl?code=zzz')).toEqual({ kind: 'none' });
    expect(parseAuthCallback('https://evil.example/auth/callback?code=zzz')).toEqual({ kind: 'none' });
    expect(parseAuthCallback(`${OAUTH_REDIRECT_URL}`)).toEqual({ kind: 'none' });
    expect(parseAuthCallback(`${OAUTH_REDIRECT_URL}?code=`)).toEqual({ kind: 'none' });
    expect(parseAuthCallback('not a url')).toEqual({ kind: 'none' });
  });
});

describe('createOAuthFlow', () => {
  it('AUTH-R1: signInWithOAuth의 redirectTo는 앱 콜백 주소 하나로 고정', async () => {
    expect(OAUTH_REDIRECT_URL).toBe('booting://auth/callback');
    for (const provider of ['kakao', 'google'] as const) {
      const t = setup();
      await t.flow.signIn(provider);
      expect(t.signInWithOAuth).toHaveBeenCalledTimes(1);
      expect(t.signInWithOAuth).toHaveBeenCalledWith({
        provider,
        options: { redirectTo: 'booting://auth/callback', skipBrowserRedirect: true },
      });
      expect(t.openAuthSession).toHaveBeenCalledWith('https://auth.example/authorize', 'booting://auth/callback');
    }
  });

  it('AUTH-R1: 브라우저에서 돌아온 code를 교환하고 성공을 돌려준다', async () => {
    const t = setup();
    await expect(t.flow.signIn('kakao')).resolves.toEqual({ status: 'success' });
    expect(t.exchangeCodeForSession).toHaveBeenCalledWith('abc');
  });

  it('AUTH-R2: 사용자가 브라우저를 닫으면 조용히 취소로 끝난다', async () => {
    const t = setup({ browser: { type: 'cancel' } });
    await expect(t.flow.signIn('google')).resolves.toEqual({ status: 'cancelled' });
    expect(t.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('AUTH-R2: 제공자가 오류를 돌려주면 오류, 접근 거부면 취소', async () => {
    const err = setup({ browser: { type: 'success', url: `${OAUTH_REDIRECT_URL}?error=server_error` } });
    await expect(err.flow.signIn('google')).resolves.toEqual({ status: 'error' });
    const denied = setup({ browser: { type: 'success', url: `${OAUTH_REDIRECT_URL}?error=access_denied` } });
    await expect(denied.flow.signIn('google')).resolves.toEqual({ status: 'cancelled' });
  });

  it('AUTH-R2: 인증 주소를 못 받거나 교환이 실패하면 오류', async () => {
    await expect(setup({ oauthError: new Error('x') }).flow.signIn('kakao')).resolves.toEqual({ status: 'error' });
    await expect(setup({ oauthUrl: null }).flow.signIn('kakao')).resolves.toEqual({ status: 'error' });
    await expect(setup({ exchangeError: new Error('x') }).flow.signIn('kakao')).resolves.toEqual({
      status: 'error',
    });
  });

  it('AUTH-R2: 같은 code가 딥링크로 다시 들어와도 한 번만 교환한다', async () => {
    const t = setup();
    await t.flow.signIn('kakao');
    await expect(t.flow.handleCallbackUrl(`${OAUTH_REDIRECT_URL}?code=abc`)).resolves.toEqual({ status: 'ignored' });
    expect(t.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R2: 콜드 스타트 딥링크의 code도 교환한다', async () => {
    const t = setup();
    await expect(t.flow.handleCallbackUrl(`${OAUTH_REDIRECT_URL}?code=cold`)).resolves.toEqual({ status: 'success' });
    expect(t.exchangeCodeForSession).toHaveBeenCalledWith('cold');
    await expect(t.flow.handleCallbackUrl('booting://other')).resolves.toEqual({ status: 'error' });
  });

  it('AUTH-R2: 브라우저 호출이 던져도 오류로 끝난다', async () => {
    const t = setup();
    t.openAuthSession.mockRejectedValueOnce(new Error('boom'));
    await expect(t.flow.signIn('kakao')).resolves.toEqual({ status: 'error' });
  });
});

describe('signInWithApple', () => {
  const make = (credential: () => Promise<{ identityToken: string | null; fullName?: string | null }>) => {
    const signInWithIdToken = jest.fn(async (_args: { provider: 'apple'; token: string; nonce: string }) => ({
      error: null as unknown,
    }));
    const getCredential = jest.fn(async (_hashedNonce: string) => credential());
    const updateUser = jest.fn(async (_args: { data: { name: string } }) => ({ error: null as unknown }));
    return {
      signInWithIdToken,
      updateUser,
      getCredential,
      run: () =>
        signInWithApple({
          auth: { signInWithIdToken, updateUser },
          getCredential,
          createNonce: async () => ({ raw: 'raw-nonce', hashed: 'hashed-nonce' }),
        }),
    };
  };

  it('AUTH-R1: identity token으로 signInWithIdToken을 부른다', async () => {
    const t = make(async () => ({ identityToken: 'tok' }));
    await expect(t.run()).resolves.toEqual({ status: 'success' });
    expect(t.signInWithIdToken).toHaveBeenCalledWith({ provider: 'apple', token: 'tok', nonce: 'raw-nonce' });
    expect(t.updateUser).not.toHaveBeenCalled();
  });

  it('AUTH-R1: Apple 로그인은 해시한 nonce를 Apple에, 원래 nonce를 Supabase에 넘긴다', async () => {
    const t = make(async () => ({ identityToken: 'tok' }));
    await t.run();
    expect(t.getCredential).toHaveBeenCalledWith('hashed-nonce');
    expect(t.signInWithIdToken.mock.calls[0]?.[0].nonce).toBe('raw-nonce');
  });

  it('AUTH-R1: nonce는 무작위 값과 그 SHA-256(hex)이다', async () => {
    const sha256 = jest.fn(async (v: string) => `sha(${v})`);
    const nonce = await createAppleNonce({ randomUUID: () => 'uuid-1', sha256 });
    expect(nonce).toEqual({ raw: 'uuid-1', hashed: 'sha(uuid-1)' });
  });

  it('AUTH-R1: nonce를 만들지 못하면 오류', async () => {
    const t = make(async () => ({ identityToken: 'tok' }));
    const result = await signInWithApple({
      auth: { signInWithIdToken: t.signInWithIdToken, updateUser: t.updateUser },
      getCredential: t.getCredential,
      createNonce: async () => {
        throw new Error('x');
      },
    });
    expect(result).toEqual({ status: 'error' });
    expect(t.getCredential).not.toHaveBeenCalled();
  });

  it('AUTH-R12: 첫 로그인 때 받은 이름은 소셜 기본값으로 쓰게 저장한다', async () => {
    const t = make(async () => ({ identityToken: 'tok', fullName: ' 김부팅 ' }));
    await t.run();
    expect(t.updateUser).toHaveBeenCalledWith({ data: { name: '김부팅' } });
  });

  it('AUTH-R2: 이름 저장이 실패해도 로그인은 성공이다', async () => {
    const t = make(async () => ({ identityToken: 'tok', fullName: '김부팅' }));
    t.updateUser.mockRejectedValueOnce(new Error('x'));
    await expect(t.run()).resolves.toEqual({ status: 'success' });
  });

  it('AUTH-R2: 사용자가 취소하면 조용히 취소, 토큰이 없거나 실패하면 오류', async () => {
    const cancel = make(async () => {
      throw Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' });
    });
    await expect(cancel.run()).resolves.toEqual({ status: 'cancelled' });
    expect(cancel.signInWithIdToken).not.toHaveBeenCalled();
    const noToken = make(async () => ({ identityToken: null }));
    await expect(noToken.run()).resolves.toEqual({ status: 'error' });
    const failed = make(async () => ({ identityToken: 'tok' }));
    failed.signInWithIdToken.mockResolvedValueOnce({ error: new Error('x') });
    await expect(failed.run()).resolves.toEqual({ status: 'error' });
    const thrown = make(async () => {
      throw new Error('other');
    });
    await expect(thrown.run()).resolves.toEqual({ status: 'error' });
  });
});

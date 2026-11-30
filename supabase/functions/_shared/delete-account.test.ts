import {
  appleClientSecret,
  handleDeleteAccount,
  runAccountDeletion,
  type DeleteAccountDeps,
  type FetchLike,
  type ProviderSecrets,
} from './delete-account.ts';

const UID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const JWT = 'header.payload.signature';
const CODE = 'apple-auth-code-c0ffee';
const REFRESH = 'apple-refresh-token-beef';
const EMAIL = 'someone@privaterelay.appleid.com';

/** 테스트용 P-256 키를 만들어 PKCS#8 PEM으로 돌려준다(Apple .p8과 같은 형식) */
async function makeAppleKey(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let bin = '';
  der.forEach((b) => (bin += String.fromCharCode(b)));
  const body = btoa(bin).replace(/(.{64})/g, '$1\n');
  return { pem: `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`, publicKey: pair.publicKey };
}

const b64urlDecode = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};
const b64urlJson = (s: string): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(b64urlDecode(s))) as Record<string, unknown>;

type Call = { url: string; headers: Record<string, string>; body: URLSearchParams };

/** 가짜 HTTP. 주소별 응답(status, json)을 정하고 호출을 기록한다 */
function fakeFetch(routes: Record<string, { status: number; json?: unknown } | 'throw'>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: init.headers, body: new URLSearchParams(init.body) });
    const r = routes[url];
    if (r === undefined || r === 'throw') throw new Error(`network down ${init.body}`);
    return {
      status: r.status,
      ok: r.status >= 200 && r.status < 300,
      json: async () => {
        if (r.json === 'not json') throw new SyntaxError('Unexpected token');
        return r.json ?? {};
      },
    };
  };
  return { fetch, calls };
}

const APPLE_TOKEN = 'https://appleid.apple.com/auth/token';
const APPLE_REVOKE = 'https://appleid.apple.com/auth/revoke';
const KAKAO_UNLINK = 'https://kapi.kakao.com/v1/user/unlink';

let appleKey: { pem: string; publicKey: CryptoKey };
beforeAll(async () => {
  appleKey = await makeAppleKey();
});

function secrets(over: Partial<ProviderSecrets> = {}): ProviderSecrets {
  return {
    appleTeamId: 'TEAM123456',
    appleKeyId: 'KEY1234567',
    applePrivateKey: appleKey.pem,
    appleClientId: 'com.example.booting',
    kakaoAdminKey: 'kakao-admin-key-secret',
    ...over,
  };
}

function setup(
  opts: {
    identities?: { provider: string; providerUserId: string | null }[];
    routes?: Record<string, { status: number; json?: unknown } | 'throw'>;
    secrets?: Partial<ProviderSecrets>;
    tokenUser?: string | null;
    rpcError?: Error;
    authNotFound?: boolean;
  } = {},
) {
  const order: string[] = [];
  const logs: string[] = [];
  const http = fakeFetch(
    opts.routes ?? {
      [APPLE_TOKEN]: { status: 200, json: { refresh_token: REFRESH, access_token: 'apple-access' } },
      [APPLE_REVOKE]: { status: 200 },
      [KAKAO_UNLINK]: { status: 200, json: { id: 123456789 } },
    },
  );
  const deps: DeleteAccountDeps = {
    secrets: secrets(opts.secrets),
    async userIdFromToken(jwt) {
      order.push(`token:${jwt}`);
      return opts.tokenUser === undefined ? UID : opts.tokenUser;
    },
    async identities(uid) {
      order.push(`identities:${uid}`);
      return opts.identities ?? [];
    },
    async rpcDeleteData(uid) {
      order.push(`rpc:${uid}`);
      if (opts.rpcError) throw opts.rpcError;
    },
    async deleteAuthUser(uid) {
      order.push(`auth:${uid}`);
      return { notFound: opts.authNotFound ?? false };
    },
    fetch: async (url, init) => {
      order.push(`http:${url}`);
      return http.fetch(url, init);
    },
    now: () => Date.parse('2026-12-01T00:00:00Z'),
    log: (line) => logs.push(line),
  };
  return { deps, order, logs, calls: http.calls };
}

describe('runAccountDeletion', () => {
  it('SOC-R7: 데이터 삭제 후 auth 삭제 순서', async () => {
    const order: string[] = [];
    await runAccountDeletion(
      {
        rpcDeleteData: async (uid) => void order.push(`rpc:${uid}`),
        deleteAuthUser: async (uid) => (order.push(`auth:${uid}`), { notFound: false }),
      },
      UID,
    );
    expect(order).toEqual([`rpc:${UID}`, `auth:${UID}`]);
  });

  it('SOC-R7: deleteUser가 user_not_found면 성공으로 본다', async () => {
    await expect(
      runAccountDeletion(
        { rpcDeleteData: async () => undefined, deleteAuthUser: async () => ({ notFound: true }) },
        UID,
      ),
    ).resolves.toBeUndefined();
  });

  it('SOC-R7: rpc 실패면 auth를 지우지 않고 오류', async () => {
    const deleteAuthUser = jest.fn(async () => ({ notFound: false }));
    await expect(
      runAccountDeletion(
        {
          rpcDeleteData: async () => {
            throw new Error('rpc_failed');
          },
          deleteAuthUser,
        },
        UID,
      ),
    ).rejects.toThrow('rpc_failed');
    expect(deleteAuthUser).not.toHaveBeenCalled();
  });
});

describe('handleDeleteAccount', () => {
  it('SOC-R7: 본문에 다른 uid가 있어도 토큰의 사용자만 지움', async () => {
    const t = setup();
    const r = await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ uid: OTHER, user_id: OTHER }), t.deps);
    expect(r.status).toBe(200);
    expect(t.order).toEqual([`token:${JWT}`, `identities:${UID}`, `rpc:${UID}`, `auth:${UID}`]);
    expect(t.order.join(' ')).not.toContain(OTHER);
  });

  it('SOC-R7: 토큰이 없거나 사용자를 찾지 못하면 401이고 아무것도 지우지 않음', async () => {
    for (const header of [null, '', 'Basic abc', 'Bearer ']) {
      const t = setup();
      expect((await handleDeleteAccount(header, '{}', t.deps)).status).toBe(401);
      expect(t.order).toEqual([]);
    }
    const unknown = setup({ tokenUser: null });
    expect((await handleDeleteAccount(`Bearer ${JWT}`, '{}', unknown.deps)).status).toBe(401);
    expect(unknown.order).toEqual([`token:${JWT}`]);

    const broken = setup();
    broken.deps.userIdFromToken = async () => {
      throw new Error('auth down');
    };
    expect((await handleDeleteAccount(`Bearer ${JWT}`, '{}', broken.deps)).status).toBe(401);
  });

  it('SOC-R7: 데이터 삭제가 실패하면 500이고 auth는 지우지 않음', async () => {
    const t = setup({ rpcError: new Error(`db down for ${EMAIL}`) });
    expect((await handleDeleteAccount(`Bearer ${JWT}`, '', t.deps)).status).toBe(500);
    expect(t.order).not.toContain(`auth:${UID}`);
    expect(t.logs.join('\n')).not.toContain(EMAIL);
  });

  it('SOC-R7: Apple 사용자는 authorizationCode로 토큰을 철회한 뒤 데이터를 지움', async () => {
    const t = setup({ identities: [{ provider: 'apple', providerUserId: 'apple-sub-1' }] });
    const r = await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps);
    expect(r.status).toBe(200);
    expect(t.order).toEqual([
      `token:${JWT}`,
      `identities:${UID}`,
      `http:${APPLE_TOKEN}`,
      `http:${APPLE_REVOKE}`,
      `rpc:${UID}`,
      `auth:${UID}`,
    ]);

    const [tokenCall, revokeCall] = t.calls;
    expect(tokenCall!.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(tokenCall!.body.get('client_id')).toBe('com.example.booting');
    expect(tokenCall!.body.get('code')).toBe(CODE);
    expect(tokenCall!.body.get('grant_type')).toBe('authorization_code');
    expect(revokeCall!.body.get('token')).toBe(REFRESH);
    expect(revokeCall!.body.get('token_type_hint')).toBe('refresh_token');
    expect(revokeCall!.body.get('client_id')).toBe('com.example.booting');

    // client_secret은 ES256 JWT(서버에서 만든 것)이고 두 요청에 같은 값을 쓴다
    const secret = tokenCall!.body.get('client_secret')!;
    expect(revokeCall!.body.get('client_secret')).toBe(secret);
    const [h, p, s] = secret.split('.');
    expect(b64urlJson(h!)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    const iat = Date.parse('2026-12-01T00:00:00Z') / 1000;
    expect(b64urlJson(p!)).toEqual({
      iss: 'TEAM123456',
      iat,
      exp: iat + 300,
      aud: 'https://appleid.apple.com',
      sub: 'com.example.booting',
    });
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      appleKey.publicKey,
      b64urlDecode(s!),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
  });

  it('SOC-R7: Apple 토큰 응답에 refresh_token이 없으면 access_token을 철회함', async () => {
    const t = setup({
      identities: [{ provider: 'apple', providerUserId: 'apple-sub-1' }],
      routes: {
        [APPLE_TOKEN]: { status: 200, json: { access_token: 'apple-access' } },
        [APPLE_REVOKE]: { status: 200 },
      },
    });
    await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps);
    expect(t.calls[1]!.body.get('token')).toBe('apple-access');
    expect(t.calls[1]!.body.get('token_type_hint')).toBe('access_token');
  });

  it('SOC-R7: Apple 사용자가 authorizationCode 없이 오면 철회를 건너뛰고 삭제는 끝까지 감', async () => {
    const t = setup({ identities: [{ provider: 'apple', providerUserId: 'apple-sub-1' }] });
    for (const body of [
      '',
      'not json',
      '[]',
      JSON.stringify({ authorizationCode: 42 }),
      JSON.stringify({ authorizationCode: '' }),
    ]) {
      t.order.length = 0;
      expect((await handleDeleteAccount(`Bearer ${JWT}`, body, t.deps)).status).toBe(200);
      expect(t.order).toEqual([`token:${JWT}`, `identities:${UID}`, `rpc:${UID}`, `auth:${UID}`]);
    }
    expect(t.logs).toContain('delete-account: apple_revoke skipped reason=no_code');
  });

  it('SOC-R7: 카카오 사용자는 Admin 키로 연결을 끊음', async () => {
    const t = setup({ identities: [{ provider: 'kakao', providerUserId: '123456789' }] });
    expect((await handleDeleteAccount(`Bearer ${JWT}`, '{}', t.deps)).status).toBe(200);
    expect(t.order).toEqual([`token:${JWT}`, `identities:${UID}`, `http:${KAKAO_UNLINK}`, `rpc:${UID}`, `auth:${UID}`]);
    const call = t.calls[0]!;
    expect(call.headers.Authorization).toBe('KakaoAK kakao-admin-key-secret');
    expect(call.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(call.body.get('target_id_type')).toBe('user_id');
    expect(call.body.get('target_id')).toBe('123456789');
  });

  it('SOC-R7: 카카오 연결 끊기 대상은 본문이 아니라 토큰 사용자의 카카오 identity', async () => {
    const t = setup({ identities: [{ provider: 'kakao', providerUserId: '123456789' }] });
    await handleDeleteAccount(
      `Bearer ${JWT}`,
      JSON.stringify({ kakaoId: '999999999', target_id: '999999999', providerUserId: '999999999' }),
      t.deps,
    );
    expect(t.calls.map((c) => c.body.get('target_id'))).toEqual(['123456789']);

    // 숫자가 아닌 회원번호는 보내지 않는다
    const bad = setup({ identities: [{ provider: 'kakao', providerUserId: '1&target_id=2' }] });
    await handleDeleteAccount(`Bearer ${JWT}`, '{}', bad.deps);
    expect(bad.calls).toEqual([]);
    expect(bad.order).toContain(`auth:${UID}`);
  });

  it('SOC-R7: 철회·연결 끊기가 실패해도 삭제는 끝까지 감', async () => {
    const identities = [
      { provider: 'apple', providerUserId: 'apple-sub-1' },
      { provider: 'kakao', providerUserId: '123456789' },
    ];
    const cases: Record<string, { status: number; json?: unknown } | 'throw'>[] = [
      {
        [APPLE_TOKEN]: { status: 400, json: { error: 'invalid_grant' } },
        [KAKAO_UNLINK]: { status: 401, json: { code: -401 } },
      },
      { [APPLE_TOKEN]: 'throw', [KAKAO_UNLINK]: 'throw' },
      {
        [APPLE_TOKEN]: { status: 200, json: { refresh_token: REFRESH } },
        [APPLE_REVOKE]: { status: 400, json: { error: 'invalid_client' } },
      },
      { [APPLE_TOKEN]: { status: 200, json: { nothing: true } } },
      { [APPLE_TOKEN]: { status: 503, json: 'not json' }, [KAKAO_UNLINK]: { status: 502, json: 'not json' } },
    ];
    for (const routes of cases) {
      const t = setup({ identities, routes });
      const r = await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps);
      expect(r.status).toBe(200);
      expect(t.order.slice(-2)).toEqual([`rpc:${UID}`, `auth:${UID}`]);
      expect(t.logs.some((l) => l.includes('failed'))).toBe(true);
    }
    // 단계 이름·HTTP 상태·공급자 error 코드만 남긴다
    const t = setup({ identities, routes: cases[0] });
    await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps);
    expect(t.logs).toEqual([
      'delete-account: apple_token failed status=400 error=invalid_grant',
      'delete-account: kakao_unlink failed status=401',
    ]);
  });

  it('SOC-R7: 철회·연결 끊기 실패 로그에 code·토큰·client_secret·이메일이 없음', async () => {
    const identities = [
      { provider: 'apple', providerUserId: EMAIL },
      { provider: 'kakao', providerUserId: '123456789' },
    ];
    const routesList: Record<string, { status: number; json?: unknown } | 'throw'>[] = [
      {
        [APPLE_TOKEN]: { status: 200, json: { refresh_token: REFRESH } },
        [APPLE_REVOKE]: { status: 400, json: { error: `bad ${REFRESH} ${EMAIL}`, error_description: CODE } },
        [KAKAO_UNLINK]: { status: 400, json: { msg: `kakao-admin-key-secret ${EMAIL}`, code: -2 } },
      },
      { [APPLE_TOKEN]: 'throw', [KAKAO_UNLINK]: 'throw' },
      { [APPLE_TOKEN]: { status: 500, json: { error: CODE } } },
    ];
    for (const routes of routesList) {
      const t = setup({ identities, routes });
      await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE, email: EMAIL }), t.deps);
      const all = t.logs.join('\n');
      expect(t.logs.length).toBeGreaterThan(0);
      const secret = t.calls.find((c) => c.body.has('client_secret'))?.body.get('client_secret');
      for (const leak of [CODE, REFRESH, 'apple-access', EMAIL, 'kakao-admin-key-secret', JWT, UID, '123456789']) {
        expect(all).not.toContain(leak);
      }
      if (secret) expect(all).not.toContain(secret);
    }
  });

  it('SOC-R7: 시크릿이 없으면 철회를 건너뛰고 삭제는 끝까지 감', async () => {
    const identities = [
      { provider: 'apple', providerUserId: 'apple-sub-1' },
      { provider: 'kakao', providerUserId: '123456789' },
    ];
    for (const missing of ['appleTeamId', 'appleKeyId', 'applePrivateKey', 'appleClientId'] as const) {
      const t = setup({ identities, secrets: { [missing]: '', kakaoAdminKey: undefined } });
      const r = await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps);
      expect(r.status).toBe(200);
      expect(t.calls).toEqual([]);
      expect(t.order).toEqual([`token:${JWT}`, `identities:${UID}`, `rpc:${UID}`, `auth:${UID}`]);
      expect(t.logs).toEqual([
        'delete-account: apple_revoke skipped reason=not_configured',
        'delete-account: kakao_unlink skipped reason=not_configured',
      ]);
    }
    // 키가 PEM이 아니면 서명 단계에서 실패로 기록하고 계속한다
    const t = setup({ identities, secrets: { applePrivateKey: 'not a key' } });
    expect(
      (await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps)).status,
    ).toBe(200);
    expect(t.logs).toContain('delete-account: apple_client_secret failed');
    expect(t.order.slice(-2)).toEqual([`rpc:${UID}`, `auth:${UID}`]);
  });

  it('SOC-R7: identity 조회가 실패해도 삭제는 끝까지 감(철회·끊기만 건너뜀)', async () => {
    const t = setup();
    t.deps.identities = async () => {
      throw new Error(`lookup failed ${EMAIL}`);
    };
    expect(
      (await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps)).status,
    ).toBe(200);
    expect(t.calls).toEqual([]);
    expect(t.logs).toEqual(['delete-account: identities failed']);
    expect(t.order.slice(-2)).toEqual([`rpc:${UID}`, `auth:${UID}`]);
  });

  it('SOC-R7: 로그인 방식이 Apple·카카오가 아니면 외부 호출 없이 삭제', async () => {
    const t = setup({ identities: [{ provider: 'google', providerUserId: 'g-1' }] });
    expect(
      (await handleDeleteAccount(`Bearer ${JWT}`, JSON.stringify({ authorizationCode: CODE }), t.deps)).status,
    ).toBe(200);
    expect(t.calls).toEqual([]);
    expect(t.logs).toEqual([]);
  });
});

describe('appleClientSecret', () => {
  it('SOC-R7: 키 헤더·본문이 없는 PEM이면 실패', async () => {
    await expect(
      appleClientSecret(
        {
          teamId: 'T',
          keyId: 'K',
          clientId: 'C',
          privateKeyPem: '-----BEGIN PRIVATE KEY-----\n-----END PRIVATE KEY-----',
        },
        0,
      ),
    ).rejects.toThrow();
  });
});

/**
 * 앱 안 계정 삭제(SOC-R7, R13, ADR-0007). delete-account 한 번 호출의 판단을 순수하게 둔다(Deno·Node 공용).
 * DB·Auth·HTTP는 deps로 받아 Jest에서 가짜로 바꾸고, Deno 셸(`delete-account/index.ts`)은 deps를 넘기기만 한다.
 *
 * 흐름: 요청 JWT의 사용자(uid) → 그 사용자의 identities(auth.admin.getUserById)
 *   → Apple 토큰 철회(본문의 authorizationCode로 /auth/token → /auth/revoke)·카카오 연결 끊기(Admin 키, /v1/user/unlink)
 *   → delete_account_data(uid) → auth 사용자 삭제.
 * - 지울 사용자는 토큰에서만 정한다. 본문에서는 authorizationCode만 읽는다(uid·카카오 회원번호를 받지 않는다).
 * - 철회·연결 끊기는 실패해도 삭제를 막지 않는다(결정 M5-Q1 #18). 시크릿이 없으면 건너뛴다.
 * - 로그에는 단계 이름·HTTP 상태·공급자 error 코드만 남긴다. 요청·응답 본문, 예외 객체, 토큰·code·이메일·id는 남기지 않는다.
 */

/** Edge Function 시크릿 APPLE_TEAM_ID·APPLE_KEY_ID·APPLE_PRIVATE_KEY·APPLE_CLIENT_ID·KAKAO_ADMIN_KEY */
export type ProviderSecrets = {
  appleTeamId?: string;
  appleKeyId?: string;
  /** App Store Connect에서 받은 .p8(PKCS#8 PEM) */
  applePrivateKey?: string;
  /** Sign in with Apple의 client_id(iOS 앱 번들 ID) */
  appleClientId?: string;
  kakaoAdminKey?: string;
};

/** 로그인 연결 하나. providerUserId는 공급자의 사용자 번호(카카오 회원번호, Apple sub) */
export type LinkedIdentity = { provider: string; providerUserId: string | null };

export type FetchLike = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string },
) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>;

export type DeletionSteps = {
  /** delete_account_data(uid) RPC(service_role) */
  rpcDeleteData(uid: string): Promise<void>;
  /** auth.admin.deleteUser(uid). 이미 없으면 notFound */
  deleteAuthUser(uid: string): Promise<{ notFound: boolean }>;
};

export type DeleteAccountDeps = DeletionSteps & {
  secrets: ProviderSecrets;
  /** auth.getUser(jwt)의 사용자 id. 유효하지 않으면 null */
  userIdFromToken(jwt: string): Promise<string | null>;
  /** auth.admin.getUserById(uid)의 identities */
  identities(uid: string): Promise<LinkedIdentity[]>;
  fetch: FetchLike;
  /** 현재 시각(ms). client_secret의 iat에 쓴다 */
  now(): number;
  log(line: string): void;
};

const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const APPLE_AUDIENCE = 'https://appleid.apple.com';
const KAKAO_UNLINK_URL = 'https://kapi.kakao.com/v1/user/unlink';
/** client_secret 유효 시간(초). 한 번 호출 안에서만 쓴다 */
const CLIENT_SECRET_TTL = 300;
const FORM = 'application/x-www-form-urlencoded';

/** 데이터 → auth 순서. 데이터 삭제가 실패하면 auth를 지우지 않고 오류를 던진다(다시 시도하면 처음부터 멱등). */
export async function runAccountDeletion(deps: DeletionSteps, uid: string): Promise<void> {
  await deps.rpcDeleteData(uid);
  await deps.deleteAuthUser(uid); // notFound(이미 지워짐)도 성공이다
}

// ─── Apple client_secret(ES256 JWT) ──────────────────────────────────

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const b64urlJson = (v: unknown): string => b64url(enc.encode(JSON.stringify(v)));

function pemToPkcs8(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\\n/g, '') // 시크릿에 줄바꿈이 "\n" 글자로 들어온 경우
    .replace(/\s+/g, '');
  if (body === '') throw new Error('empty_key');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/**
 * Apple REST API용 client_secret. 헤더 {alg: ES256, kid}, 본문 {iss: 팀 id, iat, exp, aud, sub: client_id}.
 * Web Crypto(Deno·Node 공용)로 서명한다. ECDSA 서명은 JWS가 쓰는 r||s(64바이트) 형식으로 나온다.
 */
export async function appleClientSecret(
  cfg: { teamId: string; keyId: string; clientId: string; privateKeyPem: string },
  nowMs: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(cfg.privateKeyPem),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const iat = Math.floor(nowMs / 1000);
  const signingInput = `${b64urlJson({ alg: 'ES256', kid: cfg.keyId })}.${b64urlJson({
    iss: cfg.teamId,
    iat,
    exp: iat + CLIENT_SECRET_TTL,
    aud: APPLE_AUDIENCE,
    sub: cfg.clientId,
  })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signingInput));
  return `${signingInput}.${b64url(new Uint8Array(sig))}`;
}

// ─── 외부 호출 ────────────────────────────────────────────────────────

type StepResult = { ok: true; json: unknown } | { ok: false; status: number; error: string | null };

/** 공급자 error 코드만 꺼낸다(짧은 영문 식별자일 때만. 그 밖의 값은 버린다) */
function providerErrorCode(json: unknown): string | null {
  if (typeof json !== 'object' || json === null) return null;
  const e = (json as { error?: unknown }).error;
  return typeof e === 'string' && /^[a-z_]{1,40}$/.test(e) ? e : null;
}

async function postForm(
  deps: DeleteAccountDeps,
  url: string,
  form: Record<string, string>,
  headers = {},
): Promise<StepResult> {
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await deps.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': FORM, ...headers },
      body: new URLSearchParams(form).toString(),
    });
  } catch {
    return { ok: false, status: 0, error: null };
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return res.ok ? { ok: true, json } : { ok: false, status: res.status, error: providerErrorCode(json) };
}

function logFailure(deps: DeleteAccountDeps, step: string, r: { status: number; error: string | null }): void {
  deps.log(`delete-account: ${step} failed status=${r.status}${r.error ? ` error=${r.error}` : ''}`);
}

const filled = (v: string | undefined): v is string => typeof v === 'string' && v.trim() !== '';

async function revokeApple(deps: DeleteAccountDeps, code: string | null): Promise<void> {
  const { appleTeamId, appleKeyId, applePrivateKey, appleClientId } = deps.secrets;
  if (!filled(appleTeamId) || !filled(appleKeyId) || !filled(applePrivateKey) || !filled(appleClientId)) {
    deps.log('delete-account: apple_revoke skipped reason=not_configured');
    return;
  }
  if (code === null) {
    deps.log('delete-account: apple_revoke skipped reason=no_code');
    return;
  }
  let clientSecret: string;
  try {
    clientSecret = await appleClientSecret(
      { teamId: appleTeamId, keyId: appleKeyId, clientId: appleClientId, privateKeyPem: applePrivateKey },
      deps.now(),
    );
  } catch {
    deps.log('delete-account: apple_client_secret failed');
    return;
  }

  const token = await postForm(deps, APPLE_TOKEN_URL, {
    client_id: appleClientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
  });
  if (!token.ok) {
    logFailure(deps, 'apple_token', token);
    return;
  }
  const t = (typeof token.json === 'object' && token.json !== null ? token.json : {}) as {
    refresh_token?: unknown;
    access_token?: unknown;
  };
  const revoke =
    typeof t.refresh_token === 'string' && t.refresh_token !== ''
      ? { token: t.refresh_token, token_type_hint: 'refresh_token' }
      : typeof t.access_token === 'string' && t.access_token !== ''
        ? { token: t.access_token, token_type_hint: 'access_token' }
        : null;
  if (!revoke) {
    deps.log('delete-account: apple_token failed status=200 error=no_token');
    return;
  }
  const r = await postForm(deps, APPLE_REVOKE_URL, {
    client_id: appleClientId,
    client_secret: clientSecret,
    ...revoke,
  });
  if (!r.ok) logFailure(deps, 'apple_revoke', r);
}

async function unlinkKakao(deps: DeleteAccountDeps, kakaoUserId: string | null): Promise<void> {
  const key = deps.secrets.kakaoAdminKey;
  if (!filled(key)) {
    deps.log('delete-account: kakao_unlink skipped reason=not_configured');
    return;
  }
  // 카카오 회원번호는 숫자다. 다른 값은 요청 본문을 조작할 수 있어 보내지 않는다.
  if (kakaoUserId === null || !/^\d{1,20}$/.test(kakaoUserId)) {
    deps.log('delete-account: kakao_unlink skipped reason=no_user_id');
    return;
  }
  const r = await postForm(
    deps,
    KAKAO_UNLINK_URL,
    { target_id_type: 'user_id', target_id: kakaoUserId },
    { Authorization: `KakaoAK ${key}` },
  );
  // 카카오 오류 응답의 error 필드는 쓰지 않는다(msg에 값이 섞일 수 있다). 상태만 남긴다.
  if (!r.ok) logFailure(deps, 'kakao_unlink', { status: r.status, error: null });
}

// ─── 요청 처리 ────────────────────────────────────────────────────────

function bearer(header: string | null): string | null {
  if (!header || !header.startsWith('Bearer ')) return null;
  const jwt = header.slice('Bearer '.length).trim();
  return jwt === '' ? null : jwt;
}

/** 본문에서 authorizationCode만 읽는다. 없거나 모양이 다르면 null */
function authorizationCodeOf(rawBody: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const code = (parsed as { authorizationCode?: unknown }).authorizationCode;
  return typeof code === 'string' && code.length >= 1 && code.length <= 2048 ? code : null;
}

export async function handleDeleteAccount(
  authHeader: string | null,
  rawBody: string,
  deps: DeleteAccountDeps,
): Promise<{ status: 200 | 401 | 500 }> {
  const jwt = bearer(authHeader);
  if (jwt === null) return { status: 401 };
  let uid: string | null;
  try {
    uid = await deps.userIdFromToken(jwt);
  } catch {
    uid = null;
  }
  if (!uid) return { status: 401 };

  let identities: LinkedIdentity[] = [];
  try {
    identities = await deps.identities(uid);
  } catch {
    deps.log('delete-account: identities failed');
  }
  const apple = identities.find((i) => i.provider === 'apple');
  const kakao = identities.find((i) => i.provider === 'kakao');
  if (apple) await revokeApple(deps, authorizationCodeOf(rawBody));
  if (kakao) await unlinkKakao(deps, kakao.providerUserId);

  try {
    await runAccountDeletion(deps, uid);
  } catch {
    deps.log('delete-account: delete failed');
    return { status: 500 };
  }
  return { status: 200 };
}

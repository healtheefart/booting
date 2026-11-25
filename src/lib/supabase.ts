/**
 * Supabase 연결(Task 14). 앱에는 URL과 publishable(anon) 키만 둔다(SECURITY.md "키와 비밀").
 * 세션은 기기 보안 저장소에 두고(AUTH-R8), 앱이 앞에 있을 때만 토큰 갱신을 돈다(core-beliefs 10).
 *
 * 쓰는 쪽은 `getSupabase()`만 부르면 된다. 나머지는 테스트할 수 있게 나눈 순수 함수다.
 */
import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { REQUEST_TIMEOUT_MS, withTimeout } from './fetch-timeout';
import { createSecureStorage, type AuthStorage } from './secure-storage';

export type SupabaseEnv = { url: string; anonKey: string };

/** 설정이 잘못됐을 때 던진다. 메시지에 키 값은 넣지 않는다. */
export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

const URL_NAME = 'EXPO_PUBLIC_SUPABASE_URL';
const KEY_NAME = 'EXPO_PUBLIC_SUPABASE_ANON_KEY';

/** 점 두 개로 나뉜 JWT 모양인지 */
function looksLikeJwt(key: string): boolean {
  return key.split('.').length === 3;
}

/** JWT 형식 키의 payload `role`. 읽을 수 없거나 role이 없으면 null */
function jwtRole(key: string): string | null {
  const part = key.split('.')[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload: unknown = JSON.parse(atob(padded));
    if (payload && typeof payload === 'object' && 'role' in payload && typeof payload.role === 'string') {
      return payload.role;
    }
    return null;
  } catch {
    return null;
  }
}

/** http를 허용하는 로컬 개발 주소(로컬 Supabase, Android 에뮬레이터의 PC 주소) */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

/**
 * env에서 Supabase URL과 키를 읽고 검사한다.
 * Expo는 `process.env.EXPO_PUBLIC_*`를 그대로 쓴 곳만 빌드 때 값으로 바꾸므로, 부르는 쪽에서 이름을 직접 적어 넘긴다.
 */
export function readSupabaseEnv(env: Record<string, string | undefined>): SupabaseEnv {
  const url = (env[URL_NAME] ?? '').trim().replace(/\/+$/, '');
  const anonKey = (env[KEY_NAME] ?? '').trim();

  if (!url) {
    throw new SupabaseConfigError(`${URL_NAME}가 비어 있어요. .env에 Supabase 프로젝트 URL을 넣어 주세요.`);
  }
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) {
    throw new SupabaseConfigError(
      `${URL_NAME}가 URL 형식이 아니에요. https://<프로젝트>.supabase.co 형태로 .env에 넣어 주세요.`,
    );
  }
  if (parsed.protocol === 'http:' && !LOCAL_HOSTS.has(parsed.hostname)) {
    throw new SupabaseConfigError(
      `${URL_NAME}는 https 주소여야 해요(http는 localhost 같은 로컬 개발 주소만 받아요). .env를 고쳐 주세요.`,
    );
  }

  if (!anonKey) {
    throw new SupabaseConfigError(`${KEY_NAME}가 비어 있어요. .env에 publishable(anon) 키를 넣어 주세요.`);
  }
  if (anonKey.startsWith('sb_secret_') || jwtRole(anonKey) === 'service_role') {
    throw new SupabaseConfigError(
      `${KEY_NAME}에 비밀 키(service_role 또는 sb_secret_)가 들어 있어요. 앱에는 publishable(anon) 키만 넣고, 비밀 키는 바로 재발급해 주세요.`,
    );
  }
  // 예전 형식 JWT 키는 role이 anon인 것만 받는다. 새 형식(sb_publishable_)은 JWT가 아니라 여기를 지나간다.
  if (looksLikeJwt(anonKey) && jwtRole(anonKey) !== 'anon') {
    throw new SupabaseConfigError(
      `${KEY_NAME}의 JWT 키 역할이 anon이 아니에요. 대시보드에서 publishable(anon) 키를 다시 복사해 .env에 넣어 주세요.`,
    );
  }

  return { url, anonKey };
}

/** 테스트용: 바탕 fetch와 시간 제한을 바꿀 수 있다 */
export type ClientNetOptions = { fetch?: typeof fetch; timeoutMs?: number };

export function createSupabaseClient(
  env: SupabaseEnv,
  storage: AuthStorage,
  net: ClientNetOptions = {},
): SupabaseClient {
  return createClient(env.url, env.anonKey, {
    // 응답 없는 요청이 쿼리·업로드를 영원히 붙잡지 않게 시간 제한을 둔다(fetch-timeout.ts).
    global: { fetch: withTimeout(net.fetch ?? fetch, net.timeoutMs ?? REQUEST_TIMEOUT_MS) },
    auth: {
      storage,
      autoRefreshToken: true,
      persistSession: true,
      // OAuth 콜백은 app/(auth)/callback에서 직접 code를 교환한다(AUTH-R2).
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

/** react-native `AppState`에서 쓰는 부분 */
export type AppStateLike = {
  currentState: string | null | undefined;
  addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
};

/** supabase `auth`에서 쓰는 부분 */
export type AutoRefreshLike = {
  startAutoRefresh(): Promise<void>;
  stopAutoRefresh(): Promise<void>;
};

/**
 * 앱이 앞(active)에 있을 때만 토큰 자동 갱신을 돈다. 해제 함수를 돌려준다.
 * `ready`(auth 초기화)가 끝나면(실패해도) 현재 AppState를 한 번 더 적용한다.
 */
export function bindAutoRefresh(appState: AppStateLike, auth: AutoRefreshLike, ready?: Promise<unknown>): () => void {
  let bound = true;
  const apply = (state: string | null | undefined) => {
    if (state === 'active') void auth.startAutoRefresh();
    else void auth.stopAutoRefresh();
  };
  apply(appState.currentState);
  const subscription = appState.addEventListener('change', apply);
  if (ready) {
    // auth-js(2.119) _initialize()의 finally → _handleVisibilityChange()가 비브라우저에서 startAutoRefresh()를 부르므로,
    // 초기화가 끝난 뒤 다시 적용하지 않으면 백그라운드 시작 때의 stop이 덮어써진다.
    const reapply = () => {
      if (bound) apply(appState.currentState);
    };
    ready.then(reapply, reapply);
  }
  return () => {
    bound = false;
    subscription.remove();
  };
}

let client: SupabaseClient | null = null;

/** 앱 전체에서 쓰는 클라이언트. 처음 부를 때 만들고 AppState에 갱신을 묶는다. */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const env = readSupabaseEnv({
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  });
  client = createSupabaseClient(env, createSecureStorage(SecureStore));
  // 생성자가 이미 initialize()를 시작했으므로 같은 Promise를 돌려받는다.
  bindAutoRefresh(AppState, client.auth, client.auth.initialize());
  return client;
}

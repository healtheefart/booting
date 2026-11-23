/**
 * Sentry로 나가는 이벤트에서 개인정보를 지운다(docs/SECURITY.md: 로그에 이메일·토큰·서명 URL 금지,
 * docs/conventions.md: 영상 경로·입력값·토큰은 보내지 않음).
 * Sentry SDK에 의존하지 않는 순수 함수다.
 * `Sentry.init({ beforeSend: scrubEvent, beforeSendTransaction: scrubEvent, beforeBreadcrumb: scrubBreadcrumb })`.
 */

export const REDACTED = '[제거]';

/**
 * 이벤트 어디에 있든 값을 `[제거]`로 바꾸는 키(소문자로 비교). breadcrumb `data`에서는 키째 지운다.
 * `http.query`는 Sentry http span이 URL 쿼리(서명 URL의 token)를 따로 담는 필드다.
 */
const BLOCKED_KEYS = new Set([
  'access_token',
  'refresh_token',
  'token',
  'authorization',
  'apikey',
  'code_verifier',
  'password',
  'email',
  'body',
  'values',
  'video_path',
  'thumb_path',
  'http.query',
  'query_string',
]);

const isBlockedKey = (k: string) => BLOCKED_KEYS.has(k.toLowerCase());

/** 차단 키라도 Sentry 자체 필드라 남기는 경로(안의 문자열·키는 계속 정리한다) */
const ALLOWED_PATHS = ['exception.values', 'threads.values'];

/** `scheme://...?query#hash`에서 쿼리 부분(서명 URL의 token 등). 해시는 남긴다. */
const URL_QUERY = /([a-z][a-z0-9+.-]*:\/\/[^\s?#"'<>]*)\?[^\s#"'<>]*/gi;
/** Storage 객체 URL의 버킷·경로(영상·썸네일 경로) */
const STORAGE_PATH = /(\/storage\/v1\/object\/(?:sign|public|authenticated)\/)[^\s?#"'<>]+/g;
/** 초대 링크의 코드: `booting://invite/<code>`, `https://.../invite/<code>` */
const INVITE_CODE = /([a-z][a-z0-9+.-]*:\/\/(?:[^\s?#"'<>]*\/)?invite\/)[^\s/?#"'<>]+/gi;
const PUSH_TOKEN = /Expo(?:nent)?PushToken\[[^\]]*\]/g;
const BEARER = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/g;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** 문자열 하나에서 URL 쿼리·Storage 경로·초대 코드를 떼고 토큰·Bearer·JWT·이메일을 `[제거]`로 바꾼다. */
export function scrubString(s: string): string {
  return s
    .replace(URL_QUERY, '$1')
    .replace(STORAGE_PATH, `$1${REDACTED}`)
    .replace(INVITE_CODE, `$1${REDACTED}`)
    .replace(PUSH_TOKEN, REDACTED)
    .replace(BEARER, REDACTED)
    .replace(JWT, REDACTED)
    .replace(EMAIL, REDACTED);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * 원본을 바꾸지 않고 모든 문자열을 `scrubString`하고 차단 키의 값을 `[제거]`로 바꾼 복사본을 만든다.
 * `path`는 이벤트 최상위부터의 객체 키 경로(배열 첨자는 넣지 않는다).
 */
function scrubDeep(v: unknown, seen: WeakSet<object>, path: string): unknown {
  if (typeof v === 'string') return scrubString(v);
  if (typeof v !== 'object' || v === null) return v;
  if (seen.has(v)) return '[순환]';
  seen.add(v);
  const out = Array.isArray(v)
    ? v.map((x) => scrubDeep(x, seen, path))
    : Object.fromEntries(
        Object.entries(v).map(([k, x]) => {
          const childPath = path ? `${path}.${k}` : k;
          if (isBlockedKey(k) && !ALLOWED_PATHS.includes(childPath)) return [k, REDACTED];
          return [k, scrubDeep(x, seen, childPath)];
        }),
      );
  seen.delete(v);
  return out;
}

function withoutKeys(o: Record<string, unknown>, drop: (k: string) => boolean): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([k]) => !drop(k)));
}

/** breadcrumb 하나: `data`의 차단 키를 지우고, 나머지는 `scrubDeep`과 같은 규칙으로 정리한다. */
export function scrubBreadcrumb<B extends { data?: unknown }>(b: B): B {
  const pruned = isPlainObject(b.data) ? { ...b, data: withoutKeys(b.data, isBlockedKey) } : b;
  return scrubDeep(pruned, new WeakSet(), 'breadcrumb') as B;
}

type ScrubbableEvent = {
  message?: unknown;
  exception?: unknown;
  request?: unknown;
  extra?: unknown;
  breadcrumbs?: unknown;
  user?: unknown;
  contexts?: unknown;
  tags?: unknown;
  /** transaction 이벤트(beforeSendTransaction) */
  type?: unknown;
  transaction?: unknown;
  spans?: unknown;
};

/**
 * Sentry 이벤트(오류·transaction) 전체를 정리한다.
 * - `user`는 `id`만 남긴다(이메일·이름·IP 제거).
 * - 모든 문자열에서 URL 쿼리를 떼고 Storage 객체 경로·초대 코드·`ExponentPushToken[...]`·`Bearer ...`·JWT·이메일을 `[제거]`로 바꾼다.
 * - 어디에 있든 차단 키(`BLOCKED_KEYS`, 대소문자 무시)의 값을 `[제거]`로 바꾼다. 단 `exception.values`·`threads.values`는 남긴다.
 * - `request.query_string`·`request.cookies`를 지운다.
 * - breadcrumb `data`의 차단 키는 지운다.
 * - transaction 이벤트의 `spans`(description·data)도 같은 규칙을 따른다.
 */
export function scrubEvent<E extends ScrubbableEvent>(e: E): E {
  const { user, breadcrumbs, ...rest } = e;
  const out = scrubDeep(rest, new WeakSet(), '') as E;

  if (user !== undefined) {
    const id = isPlainObject(user) ? user.id : undefined;
    out.user = id === undefined || id === null ? {} : { id };
  }
  if (breadcrumbs !== undefined) {
    out.breadcrumbs = Array.isArray(breadcrumbs)
      ? breadcrumbs.map((b) => (isPlainObject(b) ? scrubBreadcrumb(b) : scrubDeep(b, new WeakSet(), 'breadcrumbs')))
      : scrubDeep(breadcrumbs, new WeakSet(), 'breadcrumbs');
  }
  if (isPlainObject(out.request)) {
    out.request = withoutKeys(out.request, (k) => k === 'query_string' || k === 'cookies');
  }
  return out;
}

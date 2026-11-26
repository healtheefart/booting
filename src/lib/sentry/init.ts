/**
 * Sentry 시작 옵션(M2 Task 16). 정리 함수를 모든 출구(beforeSend·beforeSendTransaction·beforeBreadcrumb)에 걸고
 * 기본 개인정보 수집(sendDefaultPii)을 끈다(docs/SECURITY.md). SDK는 인자로 받아 Jest에서 옵션만 검증한다.
 * DSN은 `EXPO_PUBLIC_SENTRY_DSN`(공개 값). 없으면 Sentry를 켜지 않는다(개발·테스트 빌드).
 */
import { scrubBreadcrumb, scrubEvent } from './scrub';

export type SentryOptions = {
  dsn: string;
  sendDefaultPii: false;
  beforeSend: typeof scrubEvent;
  beforeSendTransaction: typeof scrubEvent;
  beforeBreadcrumb: typeof scrubBreadcrumb;
};

export function sentryOptions(dsn: string | undefined): SentryOptions | null {
  const value = dsn?.trim();
  if (!value) return null;
  return {
    dsn: value,
    sendDefaultPii: false,
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}

/** Sentry를 켰으면 true. `sentry`는 `@sentry/react-native` 모듈을 넘긴다. */
export function initSentry(sentry: { init(options: SentryOptions): unknown }, dsn: string | undefined): boolean {
  const options = sentryOptions(dsn);
  if (!options) return false;
  sentry.init(options);
  return true;
}

import { initSentry, sentryOptions } from './init';
import { scrubBreadcrumb, scrubEvent } from './scrub';

describe('sentryOptions', () => {
  it('QUALITY: Sentry init은 beforeSend·beforeSendTransaction·beforeBreadcrumb에 정리 함수를 걸고 sendDefaultPii는 false', () => {
    const init = jest.fn();
    expect(initSentry({ init }, 'https://key@o0.ingest.sentry.io/1')).toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
    const opts = init.mock.calls[0]![0];
    expect(opts.dsn).toBe('https://key@o0.ingest.sentry.io/1');
    expect(opts.sendDefaultPii).toBe(false);
    expect(opts.beforeSend).toBe(scrubEvent);
    expect(opts.beforeSendTransaction).toBe(scrubEvent);
    expect(opts.beforeBreadcrumb).toBe(scrubBreadcrumb);
  });

  it('QUALITY: DSN이 없으면 Sentry를 켜지 않음', () => {
    const init = jest.fn();
    expect(initSentry({ init }, undefined)).toBe(false);
    expect(initSentry({ init }, '  ')).toBe(false);
    expect(init).not.toHaveBeenCalled();
    expect(sentryOptions('')).toBeNull();
  });
});

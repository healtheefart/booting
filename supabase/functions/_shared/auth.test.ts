import { isAuthorized } from './auth.ts';

describe('isAuthorized', () => {
  it('CHAT-R8: isAuthorized는 정확한 Bearer만 true, 빈 secret·다른 값·null false', () => {
    const secret = 's3cr3t-value';
    expect(isAuthorized(`Bearer ${secret}`, secret)).toBe(true);

    expect(isAuthorized(null, secret)).toBe(false);
    expect(isAuthorized('', secret)).toBe(false);
    expect(isAuthorized(secret, secret)).toBe(false);
    expect(isAuthorized(`bearer ${secret}`, secret)).toBe(false);
    expect(isAuthorized(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorized(`Bearer ${secret.slice(0, -1)}`, secret)).toBe(false);
    expect(isAuthorized(`Bearer s3cr3t-valuX`, secret)).toBe(false);
    expect(isAuthorized(`Bearer  ${secret}`, secret)).toBe(false);

    // secret이 비어 있으면 어떤 헤더도 통과하지 않는다
    expect(isAuthorized('Bearer ', '')).toBe(false);
    expect(isAuthorized('Bearer', '')).toBe(false);
    expect(isAuthorized(null, '')).toBe(false);
  });
});

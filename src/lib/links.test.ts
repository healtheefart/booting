import { buildPolicyUrls } from './links';

describe('links', () => {
  it('SOC-R9: 링크가 https이고 /privacy·/terms로 끝남', () => {
    const urls = buildPolicyUrls('https://booting.example.com');
    expect(urls?.privacy).toMatch(/^https:\/\/.+\/privacy$/);
    expect(urls?.terms).toMatch(/^https:\/\/.+\/terms$/);
  });

  it('SOC-R9: 끝의 슬래시는 한 번만 쓴다', () => {
    expect(buildPolicyUrls('https://booting.example.com/')?.privacy).toBe('https://booting.example.com/privacy');
  });

  it('SOC-R9: 도메인이 없거나 https가 아니면 링크를 만들지 않는다(undefined/privacy 방지)', () => {
    expect(buildPolicyUrls(undefined)).toBeNull();
    expect(buildPolicyUrls('')).toBeNull();
    expect(buildPolicyUrls('http://booting.example.com')).toBeNull();
    expect(buildPolicyUrls('https://')).toBeNull();
    expect(buildPolicyUrls('https:///')).toBeNull();
    expect(buildPolicyUrls('https://exa mple')).toBeNull();
  });

  it('SOC-R9: PRIVACY_URL·TERMS_URL은 EXPO_PUBLIC_WEB_ORIGIN에서 만든다', () => {
    const prev = process.env.EXPO_PUBLIC_WEB_ORIGIN;
    try {
      process.env.EXPO_PUBLIC_WEB_ORIGIN = 'https://booting.example.com';
      jest.resetModules();
      // 모듈 로드 시점에 env를 읽으므로 require로 다시 불러온다(jest는 동적 import 미지원).
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const set = require('./links') as typeof import('./links');
      expect(set.PRIVACY_URL).toBe('https://booting.example.com/privacy');
      expect(set.TERMS_URL).toBe('https://booting.example.com/terms');

      delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
      jest.resetModules();
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const unset = require('./links') as typeof import('./links');
      expect(unset.PRIVACY_URL).toBeNull();
      expect(unset.TERMS_URL).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
      else process.env.EXPO_PUBLIC_WEB_ORIGIN = prev;
    }
  });
});

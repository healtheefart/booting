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
  });

  it('SOC-R9: PRIVACY_URL·TERMS_URL은 EXPO_PUBLIC_WEB_ORIGIN에서 만든다', () => {
    const prev = process.env.EXPO_PUBLIC_WEB_ORIGIN;
    process.env.EXPO_PUBLIC_WEB_ORIGIN = 'https://booting.example.com';
    try {
      jest.isolateModules(() => {
        const m = require('./links') as typeof import('./links');
        expect(m.PRIVACY_URL).toBe('https://booting.example.com/privacy');
        expect(m.TERMS_URL).toBe('https://booting.example.com/terms');
      });
      delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
      jest.isolateModules(() => {
        const m = require('./links') as typeof import('./links');
        expect(m.PRIVACY_URL).toBeNull();
        expect(m.TERMS_URL).toBeNull();
      });
    } finally {
      if (prev === undefined) delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
      else process.env.EXPO_PUBLIC_WEB_ORIGIN = prev;
    }
  });
});

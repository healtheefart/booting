import { buildExpoConfig } from '../../app.config';
import { buildInviteUrl } from './deeplink';
import { buildPolicyUrls } from './links';
import { parseWebOrigin } from './web-origin';

const CODE = 'AbCdEf123456';

describe('parseWebOrigin', () => {
  it('GRP-R19: https 도메인이면 끝 슬래시를 뗀 origin과 host를 돌려준다', () => {
    expect(parseWebOrigin('https://booting.example')).toEqual({
      origin: 'https://booting.example',
      host: 'booting.example',
    });
    expect(parseWebOrigin(' https://booting.example// ')).toEqual({
      origin: 'https://booting.example',
      host: 'booting.example',
    });
    expect(parseWebOrigin('https://booting.example:8443')?.host).toBe('booting.example:8443');
  });

  it('GRP-R19: 없거나 https가 아니거나 경로·쿼리·계정이 붙으면 null', () => {
    for (const bad of [
      undefined,
      '',
      'not a url',
      'http://booting.example',
      'https://',
      'https:///',
      'https://exa mple',
      'https://booting.example/app',
      'https://booting.example?x=1',
      'https://booting.example#x',
      'https://user@booting.example',
    ]) {
      expect(parseWebOrigin(bad)).toBeNull();
    }
  });

  it('GRP-R19: 앱 설정·정책 링크·초대 링크가 같은 origin 해석을 쓴다', () => {
    for (const value of [
      'https://booting.example',
      'https://booting.example/',
      ' https://booting.example ',
      'https://booting.example/app',
      'http://booting.example',
      'https://user@booting.example',
      '',
    ]) {
      const parsed = parseWebOrigin(value);
      const config = buildExpoConfig({ EXPO_PUBLIC_WEB_ORIGIN: value });
      const policy = buildPolicyUrls(value);
      let invite: string | null;
      try {
        invite = buildInviteUrl(CODE, value);
      } catch {
        invite = null;
      }
      if (parsed === null) {
        expect(config.ios?.associatedDomains).toBeUndefined();
        expect(policy).toBeNull();
        expect(invite).toBeNull();
      } else {
        expect(config.ios?.associatedDomains).toEqual([`applinks:${parsed.host}`]);
        expect(policy?.privacy).toBe(`${parsed.origin}/privacy`);
        expect(invite).toBe(`${parsed.origin}/invite/${CODE}`);
      }
    }
  });
});

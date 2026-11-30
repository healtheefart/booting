import { buildExpoConfig } from '../../app.config';

describe('app.config 초대 링크 설정', () => {
  it('GRP-R19: 도메인이 있으면 associatedDomains와 intentFilters를 만든다', () => {
    const c = buildExpoConfig({ EXPO_PUBLIC_WEB_ORIGIN: 'https://booting.example' });
    expect(c.ios?.associatedDomains).toEqual(['applinks:booting.example']);
    expect(c.android?.intentFilters).toEqual([
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: 'booting.example', pathPrefix: '/invite' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ]);
  });

  it('GRP-R19: 도메인이 없으면 링크 설정을 넣지 않는다(applinks:undefined 금지)', () => {
    const c = buildExpoConfig({});
    expect(c.ios?.associatedDomains).toBeUndefined();
    expect(c.android?.intentFilters).toBeUndefined();
    expect(JSON.stringify(c)).not.toContain('undefined');
  });

  it('GRP-R5: 카카오 키가 있을 때만 카카오 플러그인을 넣는다', () => {
    const names = (e: Record<string, string>) =>
      (buildExpoConfig(e).plugins ?? []).map((p) => (Array.isArray(p) ? p[0] : p));
    expect(names({})).not.toContain('@react-native-kakao/core');
    expect(names({ EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY: 'k1' })).toContain('@react-native-kakao/core');
  });

  it('#158: Expo 프로젝트 id와 owner가 들어 있어 푸시 토큰 등록을 건너뛰지 않는다', () => {
    const c = buildExpoConfig({});
    expect(c.owner).toBe('healtheefart');
    expect((c.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId).toBe(
      '78bbc259-66d0-4e00-b7f4-df788063d2c5',
    );
  });

  it('GRP-R19: 잘못된 origin은 무시한다', () => {
    expect(buildExpoConfig({ EXPO_PUBLIC_WEB_ORIGIN: 'not a url' }).ios?.associatedDomains).toBeUndefined();
    expect(buildExpoConfig({ EXPO_PUBLIC_WEB_ORIGIN: 'http://x.example' }).ios?.associatedDomains).toBeUndefined();
  });
});

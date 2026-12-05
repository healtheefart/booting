import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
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

  it('#186: 카카오 키 유무와 상관없이 Android 빌드에 카카오 Maven 저장소를 넣는다', () => {
    const kakaoRepo = 'https://devrepo.kakao.com/nexus/content/groups/public/';
    for (const env of [{}, { EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY: 'k1' }]) {
      const bp = (buildExpoConfig(env).plugins ?? []).find(
        (p) => Array.isArray(p) && p[0] === 'expo-build-properties',
      ) as [string, { android?: { extraMavenRepos?: string[] } }] | undefined;
      expect(bp?.[1].android?.extraMavenRepos).toContain(kakaoRepo);
    }
  });

  it('REC-R21: 앱 기본 방향은 세로이고 화면 방향 플러그인은 세로로 시작', () => {
    const c = buildExpoConfig({});
    expect(c.orientation).toBe('portrait');
    const so = (c.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-screen-orientation') as
      [string, { initialOrientation?: string }] | undefined;
    expect(so?.[1].initialOrientation).toBe('PORTRAIT_UP');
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

  it('QUALITY: EAS 빌드 프로필은 .nvmrc와 같은 Node 주 버전으로 고정(app.config.ts가 .ts 모듈을 불러옴)', () => {
    const root = join(__dirname, '..', '..');
    const major = readFileSync(join(root, '.nvmrc'), 'utf8').trim().replace(/^v/, '').split('.')[0];
    const eas = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8')) as {
      build: Record<string, { node?: string }>;
    };
    for (const [name, profile] of Object.entries(eas.build)) {
      expect([name, profile.node?.split('.')[0]]).toEqual([name, major]);
    }
  });

  it('GRP-R19: Android 앱 링크 호스트도 iOS와 같은 도메인 해석을 쓴다', () => {
    const c = buildExpoConfig({ EXPO_PUBLIC_WEB_ORIGIN: 'https://booting.example/' });
    const hosts = (c.android?.intentFilters ?? []).flatMap((f) => [f.data ?? []].flat().map((d) => d.host));
    expect(hosts).toEqual(['booting.example']);
    expect(c.ios?.associatedDomains).toEqual(['applinks:booting.example']);
  });
});

describe('app.config OS 권한 안내 문구 (M6-T10)', () => {
  const plugin = (name: string) =>
    (
      (buildExpoConfig({}).plugins ?? []).find((p) => Array.isArray(p) && p[0] === name) as
        [string, Record<string, unknown>] | undefined
    )?.[1];

  it('REEL-R6: 사진 앱 저장 권한 안내(C-020)', () => {
    expect(plugin('expo-media-library')?.savePhotosPermission).toBe(
      '하루 영상을 사진 앱에 저장하려면 사진을 추가할 수 있어야 해요.',
    );
  });

  it('AUTH-R5: 사진 고르기 권한 안내는 프로필·채팅 사진을 함께 말한다(C-501)', () => {
    expect(plugin('expo-image-picker')?.photosPermission).toBe(
      '프로필 사진과 채팅 사진을 고르려면 사진 접근을 허용해 주세요.',
    );
  });

  it('REC-R1: 카메라·마이크 안내는 그대로(C-502, C-503)', () => {
    const info = buildExpoConfig({}).ios?.infoPlist;
    expect(info?.NSCameraUsageDescription).toBe(
      '기록 영상을 찍으려면 카메라를 쓸 수 있어야 해요. 앱에서 직접 찍은 영상만 올릴 수 있어요.',
    );
    expect(info?.NSMicrophoneUsageDescription).toBe('영상에 소리를 담으려면 마이크를 쓸 수 있어야 해요.');
  });
});

describe('Sentry 소스맵 설정 (#157)', () => {
  const root = join(__dirname, '..', '..');

  it('QUALITY: metro 설정은 Sentry getSentryExpoConfig로 만들어 소스맵 debug ID를 주입한다', () => {
    const marker = { sentry: true };
    const getSentryExpoConfig = jest.fn(() => marker);
    jest.isolateModules(() => {
      jest.doMock('@sentry/react-native/metro', () => ({ getSentryExpoConfig }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const config = require('../../metro.config.js') as unknown;
      expect(config).toBe(marker);
    });
    expect(getSentryExpoConfig).toHaveBeenCalledTimes(1);
    expect((getSentryExpoConfig.mock.calls[0] as unknown[])[0]).toBe(root);
  });

  it('QUALITY: 앱 설정에 Sentry auth token이 들어가지 않음', () => {
    const fake = 'fake-sentry-auth-token-157';
    const c = buildExpoConfig({ SENTRY_AUTH_TOKEN: fake, EXPO_PUBLIC_WEB_ORIGIN: 'https://booting.example' });
    expect(JSON.stringify(c)).not.toContain(fake);

    for (const file of ['app.config.ts', 'metro.config.js', 'eas.json', 'sentry.properties']) {
      const path = join(root, file);
      if (!existsSync(path)) continue;
      const text = readFileSync(path, 'utf8');
      expect([file, /authToken|auth\.token/i.test(text)]).toEqual([file, false]);
      // eas.json의 build profile env에 평문으로 넣는 경우와 토큰 값 자체(sntrys_ 접두사)
      expect([file, /SENTRY_AUTH_TOKEN["']?\s*[:=]/.test(text), text.includes('sntrys_')]).toEqual([
        file,
        false,
        false,
      ]);
    }

    // 공개 환경 변수(EXPO_PUBLIC_*)는 JS 번들에 그대로 들어간다
    const publicName = 'EXPO_PUBLIC_' + 'SENTRY_AUTH';
    const sources: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|json)$/.test(name)) sources.push(full);
      }
    };
    walk(join(root, 'src'));
    walk(join(root, 'app'));
    for (const file of ['app.config.ts', 'metro.config.js', 'eas.json', 'package.json']) {
      if (existsSync(join(root, file))) sources.push(join(root, file));
    }
    expect(sources.filter((f) => readFileSync(f, 'utf8').includes(publicName))).toEqual([]);
  });

  it('SOC-R7: Apple 개인 키·카카오 Admin 키가 앱 코드·앱 설정에 없음', () => {
    // 계정 삭제 때 쓰는 키는 Edge Function 시크릿(delete-account)에만 둔다. 앱 설정에 넘어가지 않는다.
    const fakes = { APPLE_PRIVATE_KEY: 'fake-apple-p8-key', KAKAO_ADMIN_KEY: 'fake-kakao-admin-key' };
    expect(JSON.stringify(buildExpoConfig(fakes))).not.toMatch(/fake-apple-p8-key|fake-kakao-admin-key/);

    const sources: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|json)$/.test(name) && !/\.test\.tsx?$/.test(name)) sources.push(full);
      }
    };
    walk(join(root, 'src'));
    walk(join(root, 'app'));
    if (existsSync(join(root, 'components'))) walk(join(root, 'components'));
    for (const file of ['app.config.ts', 'metro.config.js', 'eas.json', 'package.json']) {
      if (existsSync(join(root, file))) sources.push(join(root, file));
    }
    // 시크릿 이름, PEM 개인 키, 카카오 Admin 키 인증 머리말(KakaoAK)
    const pattern = /APPLE_PRIVATE_KEY|KAKAO_ADMIN_KEY|APPLE_KEY_ID|BEGIN (EC )?PRIVATE KEY|KakaoAK/;
    expect(sources.filter((f) => pattern.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
});

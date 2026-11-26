import { buildWebFiles } from './build-web';

const env = {
  WEB_ORIGIN: 'https://booting.example',
  APPLE_TEAM_ID: 'ABCDE12345',
  IOS_BUNDLE_ID: 'app.booting',
  ANDROID_PACKAGE: 'app.booting',
  ANDROID_SHA256: ['AA:BB', 'CC:DD'],
};

describe('buildWebFiles', () => {
  it('GRP-R19: AASA appIDs와 /invite/* 경로', () => {
    const aasa = JSON.parse(buildWebFiles(env)['.well-known/apple-app-site-association'] as string);
    expect(aasa.applinks.details[0].appIDs).toEqual(['ABCDE12345.app.booting']);
    expect(aasa.applinks.details[0].components).toEqual([{ '/': '/invite/*' }]);
  });

  it('GRP-R19: assetlinks package와 sha256 목록', () => {
    const links = JSON.parse(buildWebFiles(env)['.well-known/assetlinks.json'] as string);
    expect(links[0].relation).toEqual(['delegate_permission/common.handle_all_urls']);
    expect(links[0].target).toEqual({
      namespace: 'android_app',
      package_name: 'app.booting',
      sha256_cert_fingerprints: ['AA:BB', 'CC:DD'],
    });
  });

  it('GRP-R19: 필수 env가 비면 buildWebFiles가 오류', () => {
    for (const key of ['WEB_ORIGIN', 'APPLE_TEAM_ID', 'IOS_BUNDLE_ID', 'ANDROID_PACKAGE'] as const) {
      expect(() => buildWebFiles({ ...env, [key]: '' })).toThrow(key);
    }
    expect(() => buildWebFiles({ ...env, ANDROID_SHA256: [] })).toThrow('ANDROID_SHA256');
  });
});

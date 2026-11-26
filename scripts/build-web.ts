// 초대 도메인용 정적 파일을 만든다(GRP-R19). 실행: `npx tsx scripts/build-web.ts`
// 필요한 env: WEB_ORIGIN, APPLE_TEAM_ID, IOS_BUNDLE_ID, ANDROID_PACKAGE, ANDROID_SHA256(쉼표로 구분)
// 결과는 web/.well-known/ 아래에 쓴다. 실제 값이 들어가므로 저장소에 커밋하지 않는다(.gitignore).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type WebEnv = {
  WEB_ORIGIN: string;
  APPLE_TEAM_ID: string;
  IOS_BUNDLE_ID: string;
  ANDROID_PACKAGE: string;
  ANDROID_SHA256: string[];
};

export function buildWebFiles(env: WebEnv): Record<string, string> {
  for (const key of ['WEB_ORIGIN', 'APPLE_TEAM_ID', 'IOS_BUNDLE_ID', 'ANDROID_PACKAGE'] as const) {
    if (!env[key]?.trim()) throw new Error(`${key} 값이 필요해요`);
  }
  if (!env.ANDROID_SHA256 || env.ANDROID_SHA256.length === 0) throw new Error('ANDROID_SHA256 값이 필요해요');

  // SHA-256 지문: 콜론으로 이은 16진수 32바이트(AA:BB:..., 95자)
  for (const fp of env.ANDROID_SHA256) {
    if (!/^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/.test(fp)) throw new Error('ANDROID_SHA256 형식이 올바르지 않아요');
  }

  const aasa = {
    applinks: {
      details: [{ appIDs: [`${env.APPLE_TEAM_ID}.${env.IOS_BUNDLE_ID}`], components: [{ '/': '/invite/*' }] }],
    },
  };
  const assetlinks = [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: env.ANDROID_PACKAGE,
        sha256_cert_fingerprints: env.ANDROID_SHA256,
      },
    },
  ];
  return {
    '.well-known/apple-app-site-association': JSON.stringify(aasa, null, 2),
    '.well-known/assetlinks.json': JSON.stringify(assetlinks, null, 2),
  };
}

/* istanbul ignore next -- 직접 실행할 때만 */
if (require.main === module) {
  const e = process.env;
  const files = buildWebFiles({
    WEB_ORIGIN: e.WEB_ORIGIN ?? '',
    APPLE_TEAM_ID: e.APPLE_TEAM_ID ?? '',
    IOS_BUNDLE_ID: e.IOS_BUNDLE_ID ?? '',
    ANDROID_PACKAGE: e.ANDROID_PACKAGE ?? '',
    ANDROID_SHA256: (e.ANDROID_SHA256 ?? '')
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean),
  });
  for (const [rel, body] of Object.entries(files)) {
    const out = join(__dirname, '..', 'web', rel);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, body);
    console.log(`wrote web/${rel}`);
  }
}

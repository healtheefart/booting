/**
 * @jest-environment node
 */
// ARCHITECTURE.md 의존 방향 규칙이 ESLint로 강제되는지 확인한다.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const featA = join(root, 'src/features/zz-lint-a');
const featB = join(root, 'src/features/zz-lint-b');
const featC = join(root, 'src/features/zz-lint-c');
const libDir = join(root, 'src/lib/zz-lint');

beforeAll(() => {
  // 지난 실행이 강제 종료돼 남긴 폴더가 있으면 먼저 지운다(#313)
  for (const d of [featA, featB, featC, libDir]) rmSync(d, { recursive: true, force: true });
  for (const d of [featA, featB, featC, libDir]) mkdirSync(d, { recursive: true });
  writeFileSync(join(featA, 'index.ts'), 'export const a = 1;\n');
  writeFileSync(join(featA, 'inner.ts'), 'export const inner = 1;\n');
  writeFileSync(join(featC, 'index.tsx'), 'export const c = 1;\n');
  writeFileSync(join(featC, 'inner.tsx'), 'export const innerC = 1;\n');
  writeFileSync(join(libDir, 'util.ts'), 'export const util = 1;\n');
});

afterAll(() => {
  for (const d of [featA, featB, featC, libDir]) rmSync(d, { recursive: true, force: true });
});

// #313: 테스트가 만든 임시 폴더를 `eslint .`이 읽으면, 지우는 순간과 겹쳐 ENOENT로 실패한다.
// 임시 폴더는 eslint 전역 ignore에 들어 있어야 한다(남아 있어도 다음 lint를 깨지 않는다).
it('#313: 임시 폴더는 `eslint .`이 읽지 않는다', () => {
  const files = [join(featA, 'index.ts'), join(featC, 'index.tsx'), join(libDir, 'util.ts')];
  const r = spawnSync(
    process.execPath,
    [join(root, 'node_modules/eslint/bin/eslint.js'), '--format', 'json', ...files],
    { cwd: root, encoding: 'utf8' },
  );
  const parsed = JSON.parse(r.stdout || '[]') as { filePath: string; messages: LintMessage[] }[];
  expect(parsed).toHaveLength(files.length);
  for (const f of parsed) expect(f.messages.map((m) => m.message).join('\n')).toMatch(/ignore/i);
}, 60_000);

// lint에서 빠지는 경로이므로 실제 코드를 두면 안 된다(#313 보안 검토)
it('#313: 임시 폴더 경로는 저장소에 커밋되지 않는다', () => {
  const r = spawnSync('git', ['ls-files', '--', ...[featA, featB, featC, libDir]], { cwd: root, encoding: 'utf8' });
  expect(r.status).toBe(0);
  expect(r.stdout.trim()).toBe('');
});

type LintMessage = { ruleId: string | null; message: string; line: number };

async function lint(filePath: string, code: string): Promise<LintMessage[]> {
  const r = spawnSync(
    process.execPath,
    [
      join(root, 'node_modules/eslint/bin/eslint.js'),
      '--format',
      'json',
      // 임시 폴더(zz-lint)는 `eslint .`에서 빠져 있으므로(#313) 무시 목록을 끄고 검사한다
      '--no-ignore',
      '--stdin',
      '--stdin-filename',
      join(root, filePath),
    ],
    {
      cwd: root,
      input: code,
      encoding: 'utf8',
    },
  );
  const parsed = JSON.parse(r.stdout || '[]') as { messages: LintMessage[] }[];
  return parsed[0]?.messages ?? [];
}

async function messages(filePath: string, code: string): Promise<string[]> {
  return (await lint(filePath, code)).map((m) => `${m.ruleId}: ${m.message}`);
}

it('src/lib는 features를 import할 수 없다', async () => {
  const msgs = await messages(
    'src/lib/zz-lint/x.ts',
    "import { a } from '@/src/features/zz-lint-a';\nexport const x = a;\n",
  );
  expect(msgs.join('\n')).toMatch(/src\/lib는 features/);
});

it('다른 기능의 내부 파일은 import할 수 없다(별칭)', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { inner } from '@/src/features/zz-lint-a/inner';\nexport const x = inner;\n",
  );
  expect(msgs.join('\n')).toMatch(/index\.ts/);
});

it('다른 기능의 내부 파일은 import할 수 없다(상대 경로)', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { inner } from '../zz-lint-a/inner';\nexport const x = inner;\n",
  );
  expect(msgs.join('\n')).toMatch(/index\.ts/);
});

it('다른 기능의 index.ts는 import할 수 있다', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { a } from '@/src/features/zz-lint-a';\nexport const x = a;\n",
  );
  expect(msgs.filter((m) => m.startsWith('import/no-restricted-paths'))).toEqual([]);
});

it('다른 기능의 index.tsx도 공개 진입점으로 import할 수 있다', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { c } from '@/src/features/zz-lint-c';\nexport const x = c;\n",
  );
  expect(msgs.filter((m) => m.startsWith('import/no-restricted-paths'))).toEqual([]);
});

it('index.tsx를 쓰는 기능도 내부 파일은 import할 수 없다', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { innerC } from '@/src/features/zz-lint-c/inner';\nexport const x = innerC;\n",
  );
  expect(msgs.join('\n')).toMatch(/index\.ts/);
});

it('features와 lib는 app을 import할 수 없다', async () => {
  const msgs = await messages('src/lib/zz-lint/y.ts', "import x from '@/app/_layout';\nexport const y = x;\n");
  expect(msgs.join('\n')).toMatch(/app\//);
});

it('any를 쓰면 에러', async () => {
  const msgs = await messages('src/lib/zz-lint/z.ts', 'export const z: any = 1;\n');
  expect(msgs.join('\n')).toMatch(/no-explicit-any/);
});

it('빈 catch는 에러', async () => {
  const msgs = await messages(
    'src/lib/zz-lint/w.ts',
    'export function w() {\n  try {\n    return 1;\n  } catch {}\n}\n',
  );
  expect(msgs.join('\n')).toMatch(/no-empty/);
});

// ─── core-beliefs 3: 영상은 앱 카메라로만. 기록 쪽에서 갤러리·파일 선택 모듈을 막는다(REC-R1) ───

const PICKER_MODULES = ['expo-image-picker', 'expo-media-library', 'expo-document-picker'];
const GALLERY_FILES = [
  'src/features/records/zz-gallery.ts',
  'src/features/challenges/zz-gallery.ts',
  'src/features/challenge-tab/zz-gallery.ts',
  'src/features/reel/zz-gallery.ts',
  'app/(modals)/record/zz-gallery.tsx',
];

it('CORE-3: 기록 기능·촬영 화면에서 갤러리 선택 모듈 import는 에러', async () => {
  const imports = PICKER_MODULES.map((m, i) => `import * as p${i} from '${m}';`).join('\n');
  const code = `${imports}\nexport const all = [p0, p1, p2];\n`;
  for (const file of GALLERY_FILES) {
    const errors = (await messages(file, code)).filter((m) => m.startsWith('no-restricted-imports'));
    expect(errors).toHaveLength(PICKER_MODULES.length);
    expect(errors.join('\n')).toMatch(/갤러리/);
  }
}, 120_000);

it('CORE-3: 갤러리·파일 선택 함수(pickFileAsync)도 기록 쪽에서는 에러', async () => {
  const msgs = await messages(
    'src/features/records/zz-gallery.ts',
    "import { File } from 'expo-file-system';\nexport const p = () => File.pickFileAsync();\n",
  );
  expect(msgs.filter((m) => m.startsWith('no-restricted-syntax')).join('\n')).toMatch(/갤러리/);
});

it('AUTH-R5: auth 기능의 아바타 선택은 사진 선택 모듈 import 허용', async () => {
  const msgs = await messages(
    'src/features/auth/zz-avatar.ts',
    "import * as picker from 'expo-image-picker';\nexport const p = picker;\n",
  );
  expect(msgs.filter((m) => m.startsWith('no-restricted-imports'))).toEqual([]);
});

it('CORE-3: 기록 쪽에서 다른 모듈 import는 막지 않는다', async () => {
  const msgs = await messages(
    'src/features/records/zz-ok.ts',
    "import * as fs from 'expo-file-system';\nexport const p = fs;\n",
  );
  expect(msgs.filter((m) => m.startsWith('no-restricted-imports'))).toEqual([]);
});

// ─── SOC-R8: 글씨는 AppText로만. react-native의 Text import를 막는다 ───

it('SOC-R8: lint가 features의 Text import를 막음', async () => {
  for (const file of ['src/features/zz-lint-a/zz-text.tsx', 'src/features/records/zz-text.tsx', 'app/zz-text.tsx']) {
    const msgs = await messages(file, "import { Text } from 'react-native';\nexport const T = () => <Text>a</Text>;\n");
    expect(msgs.filter((m) => m.startsWith('no-restricted-imports')).join('\n')).toMatch(/AppText/);
  }
}, 120_000);

it('SOC-R8: Text가 아닌 react-native import는 막지 않는다', async () => {
  const msgs = await messages(
    'src/features/zz-lint-a/zz-view.tsx',
    "import { View } from 'react-native';\nexport const V = () => <View />;\n",
  );
  expect(msgs.filter((m) => m.startsWith('no-restricted-imports'))).toEqual([]);
});

// ─── #88: 하루 영상 저장(REEL-R6)은 expo-media-library의 쓰기 API만 쓴다. 읽기 API는 저장 파일에서도 에러 ───

const SAVE_FILE = 'src/features/reel/merge/native-deps.ts';
const MEDIA_IMPORT = /^import \{ Asset, requestPermissionsAsync \} from 'expo-media-library';$/m;
const saveSource = () => readFileSync(join(root, SAVE_FILE), 'utf8');
const galleryErrors = (msgs: string[]) =>
  msgs.filter((m) => /^no-restricted-(imports|syntax|globals)/.test(m) && /갤러리/.test(m));

it('#88: 저장 파일의 지금 코드(쓰기 API만)는 에러 없음', async () => {
  expect(saveSource()).toMatch(MEDIA_IMPORT);
  expect(galleryErrors(await messages(SAVE_FILE, saveSource()))).toEqual([]);
});

it.each(['Query', 'getAssetsAsync', 'getAssetInfoAsync', 'getAlbumsAsync', 'Album'])(
  '#88: 저장 파일에서 읽기 API(%s) import는 에러',
  async (name) => {
    const code = saveSource().replace(
      MEDIA_IMPORT,
      `import { Asset, requestPermissionsAsync, ${name} } from 'expo-media-library';`,
    );
    expect(galleryErrors(await messages(SAVE_FILE, code))).toHaveLength(1);
  },
  60_000,
);

it('#88: 저장 파일에서 expo-media-library 전체(namespace) import는 에러', async () => {
  const code = saveSource().replace(MEDIA_IMPORT, "import * as MediaLibrary from 'expo-media-library';");
  expect(galleryErrors(await messages(SAVE_FILE, code)).length).toBeGreaterThan(0);
});

it('#88: 저장 파일에서 id로 기존 사진을 여는 new Asset(id)는 에러', async () => {
  const code = `${saveSource()}\nexport const peek = (id: string) => new Asset(id);\n`;
  expect(galleryErrors(await messages(SAVE_FILE, code))).toHaveLength(1);
});

it('#88: 저장 파일에서도 다른 갤러리 선택 모듈과 pickFileAsync는 여전히 에러', async () => {
  const code = `${saveSource()}\nimport * as picker from 'expo-image-picker';\nexport const p = [picker, () => File.pickFileAsync()];\n`;
  expect(galleryErrors(await messages(SAVE_FILE, code))).toHaveLength(2);
});

it.each(['getAlbums', 'getAssets', 'getUri', 'getInfo', 'getExif', 'getLocation', 'getLivePhotoVideoUri'])(
  '#88: 저장 파일에서 Asset·Album 인스턴스의 읽기 메서드(%s) 호출은 에러',
  async (method) => {
    const code = `${saveSource()}\nexport const peek = async (uri: string) => (await Asset.create(uri)).${method}();\n`;
    expect(galleryErrors(await messages(SAVE_FILE, code))).toHaveLength(1);
  },
  60_000,
);

it('#88: 저장 파일에서 Asset을 다른 이름으로 import하면 에러', async () => {
  const code = saveSource().replace(
    MEDIA_IMPORT,
    "import { Asset as A, requestPermissionsAsync } from 'expo-media-library';\nexport const B = A;",
  );
  expect(galleryErrors(await messages(SAVE_FILE, code))).toHaveLength(1);
});

// ─── #133: expo-media-library는 기록 쪽 밖에서도 금지. 저장 파일(쓰기 API)만 예외 ───

const OUTSIDE_FILES = [
  'src/features/my-records/zz-gallery.ts',
  'src/features/auth/zz-gallery.ts',
  'src/lib/zz-lint/zz-gallery.ts',
  'app/zz-gallery.tsx',
  'components/zz-gallery.tsx',
];

it('#133: 기록 쪽 밖의 기능·공용 코드에서도 expo-media-library 읽기 API import는 에러', async () => {
  for (const file of OUTSIDE_FILES) {
    const msgs = await messages(file, "import { Query } from 'expo-media-library';\nexport const q = Query;\n");
    expect(galleryErrors(msgs)).toHaveLength(1);
  }
}, 120_000);

it('#133: 기록 쪽 밖에서 expo-media-library namespace import와 re-export도 에러', async () => {
  const msgs = await messages(
    'src/features/my-records/zz-gallery.ts',
    "import * as M from 'expo-media-library';\nexport const m = M;\nexport * from 'expo-media-library';\n",
  );
  expect(galleryErrors(msgs)).toHaveLength(2);
});

it('#133: 전체 금지를 더해도 features·app의 Text 금지(SOC-R8)는 그대로', async () => {
  for (const file of ['src/features/my-records/zz-text.tsx', 'app/zz-text.tsx']) {
    const code =
      "import { Text } from 'react-native';\nimport { Query } from 'expo-media-library';\nexport const T = () => <Text>{String(Query)}</Text>;\n";
    const msgs = (await messages(file, code)).filter((m) => m.startsWith('no-restricted-imports'));
    expect(msgs.join('\n')).toMatch(/AppText/);
    expect(msgs.join('\n')).toMatch(/갤러리/);
  }
}, 120_000);

// ─── #134: 동적 import, require, import = require로 갤러리 모듈을 불러도 에러 ───
// 모듈 이름을 템플릿 문자열·이어 붙이기·변수로 숨기면 검사가 이름을 볼 수 없으므로, 리터럴이 아닌 동적 로딩은 통째로 막는다.

const loaders = (m: string) => [
  (n: string) => `export const ${n} = () => import('${m}');`,
  (n: string) => `export const ${n} = require('${m}');`,
  (n: string) => `import ${n} = require('${m}');\nexport const ${n}x = ${n};`,
  (n: string) => `export const ${n} = () => import('${m}/build/x');`,
  (n: string) => `export const ${n} = () => import(\`${m}\`);`,
  (n: string) => `export const ${n} = require('${m.slice(0, 5)}' + '${m.slice(5)}');`,
  (n: string) => `const ${n}m = '${m}';\nexport const ${n} = () => import(${n}m);`,
];
// 불러오는 방식마다 갤러리 에러가 하나씩 나야 한다(eslint를 한 번만 돌리려고 한 파일에 모은다)
const loaderSource = (m: string) =>
  `${loaders(m)
    .map((l, i) => l(`zzL${i}`))
    .join('\n')}\n`;
const LOADER_COUNT = loaders('x').length;

it('#134: 기록 쪽에서 동적 import·require로 갤러리 선택 모듈을 불러오면 에러', async () => {
  for (const m of PICKER_MODULES) {
    const msgs = await messages('src/features/records/zz-gallery.ts', loaderSource(m));
    expect({ m, n: galleryErrors(msgs).length }).toEqual({ m, n: LOADER_COUNT });
  }
}, 120_000);

it('#134: 기록 쪽의 .js 파일에서도 갤러리 선택 모듈 import는 에러', async () => {
  const msgs = await messages(
    'src/features/records/zz-gallery.js',
    "import * as P from 'expo-image-picker';\nexport const p = P;\n",
  );
  expect(galleryErrors(msgs)).toHaveLength(1);
});

it('#134: 저장 파일에서도 동적 import·require로 expo-media-library를 불러오면 에러', async () => {
  const msgs = await messages(SAVE_FILE, `${saveSource()}\n${loaderSource('expo-media-library')}`);
  expect(galleryErrors(msgs)).toHaveLength(LOADER_COUNT);
});

it('#133·#134: 기록 쪽 밖에서 동적 import·require로 expo-media-library를 불러오면 에러', async () => {
  for (const file of ['src/lib/zz-lint/zz-gallery.ts', 'src/features/my-records/zz-gallery.ts', 'app/zz-gallery.tsx']) {
    const msgs = await messages(file, loaderSource('expo-media-library'));
    expect({ file, n: galleryErrors(msgs).length }).toEqual({ file, n: LOADER_COUNT });
  }
}, 120_000);

it('#133: .mjs·.cjs 파일에서도 expo-media-library는 에러', async () => {
  const mjs = await messages(
    'src/lib/zz-lint/zz-gallery.mjs',
    "import { Query } from 'expo-media-library';\nexport const q = Query;\n",
  );
  expect(galleryErrors(mjs)).toHaveLength(1);
  const cjs = await messages('src/lib/zz-lint/zz-gallery.cjs', "module.exports = require('expo-media-library');\n");
  expect(galleryErrors(cjs)).toHaveLength(1);
});

it('#134: auth의 아바타 선택은 동적 import도 허용, 다른 모듈의 동적 import는 막지 않는다', async () => {
  const auth = await messages(
    'src/features/auth/zz-avatar.ts',
    "export const p = () => import('expo-image-picker');\n",
  );
  expect(galleryErrors(auth)).toEqual([]);
  const rec = await messages('src/features/records/zz-ok.ts', "export const p = () => import('expo-file-system');\n");
  expect(galleryErrors(rec)).toEqual([]);
});

// ─── #142: 패키지를 import하지 않고 네이티브 모듈 이름으로 직접 불러도 에러 ───
// 저장 기능 때문에 사진 앱 네이티브 모듈은 바이너리에 들어 있다. expo·expo-modules-core의 로더로 이름을 넘기는 길을 막는다.

// 모듈 이름을 'Expo' + '...'로 이어 붙여 이름 검사가 볼 수 없게 한다(#154)
const split = (name: string) => `'${name.slice(0, 4)}' + '${name.slice(4)}'`;

// 경로마다 한 줄씩 한 파일에 모아 eslint를 한 번만 돌리고, 줄마다 갤러리 에러가 있는지 본다(i번 경로 = i+1번 줄)
const nativeLoaders = (name: string) => [
  (n: string) =>
    `import { requireNativeModule } from 'expo-modules-core'; export const ${n} = requireNativeModule('${name}');`,
  (n: string) =>
    `import { requireOptionalNativeModule } from 'expo'; export const ${n} = requireOptionalNativeModule('${name}');`,
  (n: string) =>
    `import * as ${n}C from 'expo-modules-core'; export const ${n} = ${n}C.requireNativeModule('${name}');`,
  (n: string) => `import { requireNativeModule as ${n}R } from 'expo'; export const ${n} = ${n}R('${name}');`,
  // 0번 줄에서 import한 requireNativeModule에 이름을 변수로 넘긴다
  (n: string) => `const ${n}m = '${name}'; export const ${n} = requireNativeModule(${n}m);`,
  // 로더를 거치지 않고 네이티브 모듈 객체에 바로 접근하는 길(로더 본체도 이 길로 찾는다)
  (n: string) =>
    `import { NativeModulesProxy } from 'expo-modules-core'; export const ${n} = NativeModulesProxy.${name};`,
  (n: string) => `export const ${n} = globalThis.expo?.modules?.${name};`,
  (n: string) => `export const ${n} = globalThis.expo.modules['${name}'];`,
  (n: string) => `export const ${n} = globalThis.expo.modules[\`${name}\`];`,
  (n: string) =>
    `import { TurboModuleRegistry } from 'react-native'; export const ${n} = TurboModuleRegistry.get('${name}');`,
  (n: string) =>
    `import * as ${n}K from 'expo-modules-core'; export const ${n} = ${n}K['requireNativeModule']('${name}');`,
  // #154: 로더를 호출 위치·named import 말고 다른 형태로 가져와 이어 붙인 이름을 넘긴다(이름 검사가 볼 수 없다)
  (n: string) =>
    `import * as ${n}K from 'expo-modules-core'; export const ${n} = ${n}K['requireNativeModule'](${split(name)});`,
  (n: string) =>
    `import * as ${n}K from 'expo-modules-core'; export const ${n} = ${n}K[\`requireNativeModule\`](${split(name)});`,
  (n: string) =>
    `const { requireNativeModule: ${n}r } = require('expo-modules-core'); export const ${n} = ${n}r(${split(name)});`,
  (n: string) =>
    `import * as ${n}C from 'expo-modules-core'; const ${n}r = ${n}C.requireNativeModule; export const ${n} = ${n}r(${split(name)});`,
  // 0번 줄에서 import한 requireNativeModule
  (n: string) => `export const ${n} = requireNativeModule.call(null, ${split(name)});`,
  (n: string) => `export { requireOptionalNativeModule as ${n} } from 'expo';`,
  // #163: 로더·모듈 이름을 이어 붙여 대괄호로 꺼낸다. 이름을 쫓지 않고 모듈 객체·네이티브 모듈 객체 입구를 닫는다
  (n: string) =>
    `import * as ${n}K from 'expo-modules-core'; export const ${n} = ${n}K['require' + 'NativeModule'](${split(name)});`,
  (n: string) =>
    `import * as ${n}K from 'expo'; const { ['require' + 'NativeModule']: ${n}r } = ${n}K; export const ${n} = ${n}r(${split(name)});`,
  (n: string) =>
    `import ${n}K from 'expo-modules-core'; export const ${n} = ${n}K['require' + 'NativeModule'](${split(name)});`,
  (n: string) =>
    `export const ${n} = import('expo-modules-core').then((k) => k['require' + 'NativeModule'](${split(name)}));`,
  (n: string) =>
    `const ${n}K = require('expo'); export const ${n} = ${n}K['require' + 'NativeModule'](${split(name)});`,
  (n: string) =>
    `import ${n}K = require('expo-modules-core'); export const ${n} = ${n}K['require' + 'NativeModule'](${split(name)});`,
  (n: string) =>
    `import * as ${n}K from 'expo-modules-core/build/requireNativeModule'; export const ${n} = ${n}K['require' + 'NativeModule'](${split(name)});`,
  // 다른 파일이 이 파일을 namespace import하면 로더를 대괄호로 꺼낼 수 있다
  () => `export * from 'expo-modules-core';`,
  (n: string) => `export * as ${n} from 'expo';`,
  (n: string) => `export const ${n} = globalThis.expo.modules[${split(name)}];`,
  (n: string) => `export const ${n} = globalThis['expo']?.['modules']?.[${split(name)}];`,
  (n: string) => `const ${n}g = globalThis; export const ${n} = ${n}g.expo.modules[${split(name)}];`,
  (n: string) => `export const ${n} = expo.modules[${split(name)}];`,
  (n: string) =>
    `import { NativeModulesProxy } from 'expo-modules-core'; export const ${n} = NativeModulesProxy[${split(name)}];`,
  (n: string) =>
    `import { TurboModuleRegistry } from 'react-native'; export const ${n} = TurboModuleRegistry.get(${split(name)});`,
  (n: string) =>
    `import * as ${n}RN from 'react-native'; export const ${n} = ${n}RN['TurboModuleRegistry'].get(${split(name)});`,
  // #163 보안 검토: 전역 expo를 다른 형태로 꺼내기, default 이름으로 들여오기, react-native 쪽 입구
  (n: string) => `export const ${n} = globalThis['ex' + 'po'].modules[${split(name)}];`,
  (n: string) => `const { modules: ${n}m } = globalThis.expo; export const ${n} = ${n}m[${split(name)}];`,
  (n: string) => `const { modules: ${n}m } = expo; export const ${n} = ${n}m[${split(name)}];`,
  (n: string) =>
    `import { default as ${n}P } from 'expo-modules-core/build/NativeModulesProxy'; export const ${n} = ${n}P[${split(name)}];`,
  (n: string) => `export { default as ${n} } from 'expo-modules-core';`,
  (n: string) =>
    `import { get as ${n}g } from 'react-native/Libraries/TurboModule/TurboModuleRegistry'; export const ${n} = ${n}g(${split(name)});`,
  (n: string) => `export const ${n} = require('react-native')['Turbo' + 'ModuleRegistry'].get(${split(name)});`,
  (n: string) =>
    `import { NativeModules } from 'react-native'; export const ${n} = NativeModules['NativeUnimodule' + 'Proxy'].callMethod(${split(name)});`,
  (n: string) => `export const ${n} = globalThis.nativeModuleProxy[${split(name)}];`,
  (n: string) => `export const ${n} = globalThis.__turboModuleProxy(${split(name)});`,
  // #168: 뷰 로더도 모듈 이름으로 네이티브 모듈을 불러온다(뷰 함수를 붙이려고 requireNativeModule을 부른다)
  (n: string) => `import { requireNativeView } from 'expo'; export const ${n} = requireNativeView(${split(name)});`,
  (n: string) =>
    `import { requireNativeViewManager } from 'expo-modules-core'; export const ${n} = requireNativeViewManager(${split(name)});`,
  (n: string) => `import { requireNativeView as ${n}V } from 'expo'; export const ${n} = ${n}V('${name}');`,
];
const NATIVE_LOADER_COUNT = nativeLoaders('x').length;
// 모듈 이름과 상관없이 어디서나 막는 형태: 이름이 보이는 named import 로더 호출(0, 1) 말고 모두.
// 로더 별칭·변수 인자·꺼내 쓴 로더(#154)와 expo 모듈 객체 전체·네이티브 모듈 객체 입구(#163), 뷰 로더(#168)
const NAME_FREE_LOADERS = Array.from({ length: NATIVE_LOADER_COUNT }, (_, i) => i).filter((i) => i > 1);
const nativeSource = (name: string) =>
  `${nativeLoaders(name)
    .map((l, i) => l(`zzN${i}`))
    .join('\n')}\n`;

// 갤러리 에러가 난 경로 번호(줄 번호 - 1)
async function caughtLoaders(filePath: string, code: string): Promise<number[]> {
  const lines = (await lint(filePath, code))
    .filter((m) => /^no-restricted-(imports|syntax|globals)$/.test(m.ruleId ?? '') && /갤러리/.test(m.message))
    .map((m) => m.line - 1);
  return [...new Set(lines)].sort((a, b) => a - b);
}
const ALL_LOADERS = Array.from({ length: NATIVE_LOADER_COUNT }, (_, i) => i);

it('#142: 어디서든 사진 앱 네이티브 모듈(ExpoMediaLibrary)을 이름으로 직접 불러오면 에러', async () => {
  for (const file of [
    'src/lib/zz-lint/zz-native.ts',
    'src/features/my-records/zz-native.ts',
    'app/zz-native.tsx',
    SAVE_FILE,
  ]) {
    for (const name of ['ExpoMediaLibrary', 'ExpoMediaLibraryNext']) {
      const caught = await caughtLoaders(file, nativeSource(name));
      expect({ file, name, caught }).toEqual({ file, name, caught: ALL_LOADERS });
    }
  }
}, 120_000);

it('#142: 기록 쪽에서 갤러리·파일 선택 네이티브 모듈을 이름으로 불러오면 에러', async () => {
  for (const name of ['ExponentImagePicker', 'ExpoDocumentPicker']) {
    const caught = await caughtLoaders('src/features/records/zz-native.ts', nativeSource(name));
    expect({ name, caught }).toEqual({ name, caught: ALL_LOADERS });
  }
}, 60_000);

it('#142: 다른 네이티브 모듈과 auth의 사진 선택 모듈은 막지 않는다', async () => {
  const clip = await messages(
    'modules/clip-merger/src/zz-native.ts',
    "import { requireOptionalNativeModule } from 'expo';\nexport default requireOptionalNativeModule('ClipMerger');\n",
  );
  expect(galleryErrors(clip)).toEqual([]);
  // #168: 다른 모듈의 뷰를 따옴표 이름으로 바로 불러오는 것은 막지 않는다
  const view = await messages(
    'src/features/records/zz-view.ts',
    "import { requireNativeView } from 'expo';\nexport default requireNativeView('ClipMerger');\n",
  );
  expect(galleryErrors(view)).toEqual([]);
  // #154: 테스트에서 로더를 가짜로 바꾸는 객체 키는 로더를 꺼내 쓰는 것이 아니다
  const mock = await messages(
    'modules/clip-merger/zz-native.test.ts',
    "jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));\n",
  );
  expect(galleryErrors(mock)).toEqual([]);
  // #163: globalThis에서 이름을 적어 꺼내기, expo라는 지역 변수, expo의 하위 경로 named import는 막지 않는다
  const ok = await messages(
    'src/features/records/zz-ok.ts',
    [
      "import type { ExpoConfig } from 'expo/config';",
      "import { registerRootComponent } from 'expo';",
      'const expo = {} as ExpoConfig;',
      'export const n = expo.name;',
      '(globalThis as { fetch: unknown }).fetch = registerRootComponent;',
      'export const f = globalThis.fetch;',
      "export const s = { global: { fetch: globalThis['fetch'] } };",
      '',
    ].join('\n'),
  );
  expect(galleryErrors(ok)).toEqual([]);
  const auth = await caughtLoaders('src/features/auth/zz-native.ts', nativeSource('ExponentImagePicker'));
  expect(auth).toEqual(NAME_FREE_LOADERS);
}, 60_000);

// core-beliefs 14(M6-T12): 화면 파일은 hex 색 대신 역할 토큰, 안내용 팝업 대신 useNotice를 쓴다.
const HEX_MESSAGE = /색은 src\/lib\/theme의 역할 토큰\(colors\.\*\)을 쓰세요/;
const ALERT_MESSAGE = /안내용 팝업 대신 components\/notice\.tsx의 useNotice\(\)\.show를 쓰세요/;

it('core-beliefs 14: 화면 파일의 hex 색 직접 쓰기는 lint 오류', async () => {
  const code = "export const a = { color: '#fff' };\nexport const b = '#1A2B3C';\nexport const c = '#11223344';\n";
  for (const file of ['app/zz-lint.tsx', 'components/zz-lint.tsx', 'src/features/zz-lint-a/zz.tsx']) {
    const msgs = await messages(file, code);
    expect(msgs.filter((m) => HEX_MESSAGE.test(m))).toHaveLength(3);
  }
  // JSX 속성의 hex 색도 잡는다
  const jsx = await messages(
    'components/zz-lint.tsx',
    "import { View } from 'react-native';\nexport const V = () => <View style={{ backgroundColor: '#ABCDEF' }} />;\n",
  );
  expect(jsx.filter((m) => HEX_MESSAGE.test(m))).toHaveLength(1);
  // 기록 쪽(갤러리 금지 블록이 덮어쓰는 곳)에서도 같은 규칙이 켜져 있고 갤러리 금지도 그대로다
  const rec = await messages(
    'src/features/records/zz-lint.tsx',
    "import * as P from 'expo-image-picker';\nexport const a = { color: '#000000', p: P };\n",
  );
  expect(rec.filter((m) => HEX_MESSAGE.test(m))).toHaveLength(1);
  expect(rec.join('\n')).toMatch(/갤러리 업로드 금지/);
  // 전체 금지(expo-media-library 동적 불러오기)도 화면 파일에서 그대로다
  const media = await messages('app/zz-lint.tsx', "export const m = import('expo-media-library');\n");
  expect(media.join('\n')).toMatch(/갤러리 업로드 금지/);
}, 60_000);

it('core-beliefs 14: src/lib/theme의 hex 색은 통과', async () => {
  const code = "export const a = { color: '#fff' };\nexport const b = '#1A2B3C';\n";
  for (const file of ['src/lib/theme/zz-lint.tsx', 'src/lib/theme/zz-lint.ts', 'app/zz-lint.ts']) {
    const msgs = await messages(file, code);
    expect(msgs.filter((m) => HEX_MESSAGE.test(m))).toEqual([]);
  }
  // hex가 아닌 문자열(# 뒤 다른 글자, 길이 5·7)은 막지 않는다
  const other = await messages('app/zz-lint.tsx', "export const a = ['#tag', '#12345', '#1234567', 'fff'];\n");
  expect(other.filter((m) => HEX_MESSAGE.test(m))).toEqual([]);
}, 60_000);

it('core-beliefs 14: 확인 버튼만 있는 Alert.alert는 lint 오류', async () => {
  const code = [
    "import { Alert } from 'react-native';",
    "export const a = () => Alert.alert('저장했어요');",
    "export const b = () => Alert.alert('제목', '본문', [{ text: '확인' }]);",
    "export const c = () => Alert.alert('제목', '본문', [{ text: '확인', style: 'default' }]);",
    '',
  ].join('\n');
  for (const file of ['app/zz-lint.tsx', 'components/zz-lint.tsx', 'src/features/zz-lint-a/zz.tsx']) {
    const msgs = await messages(file, code);
    expect(msgs.filter((m) => ALERT_MESSAGE.test(m))).toHaveLength(3);
  }
}, 60_000);

it('core-beliefs 14: destructive·cancel 버튼이 있는 Alert.alert는 통과', async () => {
  const code = [
    "import { Alert } from 'react-native';",
    "export const a = (go: () => void) => Alert.alert('지울까요?', undefined, [{ text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: go }]);",
    "export const b = (go: () => void) => Alert.alert('나갈까요?', '본문', [{ text: '나가기', style: 'destructive', onPress: go }]);",
    "export const c = () => Alert.alert('고르세요', undefined, [{ text: '하나' }, { text: '닫기', style: 'cancel' }]);",
    '',
  ].join('\n');
  const msgs = await messages('app/zz-lint.tsx', code);
  expect(msgs.filter((m) => ALERT_MESSAGE.test(m))).toEqual([]);
}, 60_000);

it('core-beliefs 14: 기록 쪽 화면 파일에서도 동적 import·pickFileAsync 갤러리 금지는 그대로', async () => {
  // 화면 규칙 블록이 같은 no-restricted-syntax를 덮어써 갤러리 금지 문법 검사가 꺼지면 안 된다(보안 검토 M6-T12)
  for (const file of [
    'src/features/records/zz-lint.tsx',
    'src/features/challenges/zz-lint.tsx',
    'src/features/challenge-tab/zz-lint.tsx',
    'src/features/reel/zz-lint.tsx',
    'app/(modals)/record/zz-lint.tsx',
  ]) {
    const dyn = await messages(file, "export const p = import('expo-image-picker');\n");
    expect(dyn.join('\n')).toMatch(/갤러리 업로드 금지.*동적 import나 require로도/);
    const pick = await messages(file, 'export const go = (X: { pickFileAsync: () => void }) => X.pickFileAsync();\n');
    expect(pick.join('\n')).toMatch(/갤러리·파일 선택 함수는 쓸 수 없어요/);
    // 화면 규칙도 함께 켜져 있다
    const hex = await messages(file, "export const c = '#abc';\n");
    expect(hex.filter((m) => HEX_MESSAGE.test(m))).toHaveLength(1);
  }
}, 60_000);

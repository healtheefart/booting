// ESLint flat config. 의존 방향 규칙은 ARCHITECTURE.md "의존 방향"을 기계로 강제한다.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');
const fs = require('node:fs');
const path = require('node:path');

const featuresDir = path.join(__dirname, 'src', 'features');
const features = fs.existsSync(featuresDir)
  ? fs
      .readdirSync(featuresDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  : [];

// 기능마다: 다른 기능은 공개 진입점(index.ts 또는 index.tsx)만 import 가능
const featureZones = features.map((name) => ({
  target: `./src/features/${name}`,
  from: './src/features',
  except: [`./${name}`, ...features.filter((o) => o !== name).flatMap((o) => [`./${o}/index.ts`, `./${o}/index.tsx`])],
  message:
    '다른 기능은 그 기능의 index.ts(또는 index.tsx)로만 import하세요. 예: `@/src/features/auth`. 필요한 것은 그 기능의 index.ts에서 export하세요.',
}));

// core-beliefs 3, REC-R1: 기록 쪽에서 막는 갤러리·파일 선택 모듈
const GALLERY_MODULES = [
  'expo-image-picker',
  'expo-image-picker/*',
  'expo-media-library',
  'expo-media-library/*',
  'expo-document-picker',
  'expo-document-picker/*',
];
const GALLERY_IMPORT_MESSAGE =
  '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). 갤러리·파일 선택 모듈은 쓸 수 없어요.';
// #133: 사진 앱을 읽는 expo-media-library는 기록 쪽 밖에서도 금지한다(저장 파일만 쓰기 API 허용).
const MEDIA_LIBRARY_PATTERN = {
  group: ['expo-media-library', 'expo-media-library/*'],
  message: GALLERY_IMPORT_MESSAGE,
};
// #134: 동적 import()와 require()는 no-restricted-imports가 보지 않으므로 문법으로 막는다.
// (TS의 import x = require()는 no-restricted-imports가 잡는다. 저장 파일만 예외라 그 블록에서 따로 막는다)
// 하위 경로(모듈/...)도 막는다. esquery 정규식 안에는 '/'를 쓸 수 없어 유니코드 이스케이프(u002F)로 적는다.
const DYNAMIC_SOURCE_MESSAGE =
  '갤러리 업로드 금지 검사(core-beliefs 3)가 모듈 이름을 볼 수 있게, import()와 require()에는 따옴표 문자열만 쓰세요.';
// #142: 패키지를 거치지 않고 expo·expo-modules-core의 로더에 네이티브 모듈 이름을 넘겨도 같은 기능을 쓸 수 있다.
// 사진 앱 네이티브 모듈은 저장 기능 때문에 바이너리에 들어 있으므로, 로더 이름·인자를 문법으로 막는다.
// #168: 뷰 로더(requireNativeView, requireNativeViewManager)도 뷰 함수를 붙이려고 같은 이름으로 모듈을 불러오므로 넓게 막는다.
const NATIVE_LOADER = '/^require(OptionalNativeModule|NativeModule|NativeView|NativeViewManager)$/';
const NATIVE_LOADER_CALL = `CallExpression:matches([callee.name=${NATIVE_LOADER}], [callee.property.name=${NATIVE_LOADER}])`;
// #154: 로더를 꺼내 담거나(구조 분해·변수·.call·re-export) 대괄호로 부르면 인자 검사를 비켜 간다.
// 로더 이름은 바로 호출하는 자리, import 이름, 객체 리터럴의 키(테스트의 jest.mock)에만 쓸 수 있다.
const NATIVE_LOADER_ELSEWHERE = `:matches(Identifier[name=${NATIVE_LOADER}]:not(CallExpression > Identifier.callee, CallExpression > MemberExpression.callee[computed=false] > Identifier.property, ImportSpecifier > Identifier, ObjectExpression > Property[computed=false][shorthand=false] > Identifier.key), Literal[value=${NATIVE_LOADER}], TemplateElement[value.raw=${NATIVE_LOADER}])`;
// #163: 로더·모듈 이름을 이어 붙여 대괄호로 꺼내면 이름 검사가 볼 수 없다. 이름을 쫓지 않고 입구를 닫는다.
// expo·expo-modules-core·react-native는 named import·named re-export로만 쓰고(모듈 객체 전체를 담지 않는다),
// expo-modules-core·react-native의 하위 경로(내부 파일)는 불러올 수 없다.
// 네이티브 모듈 객체 입구(NativeModulesProxy, TurboModuleRegistry, NativeModules, 전역 expo 등)는 이름과 상관없이 쓸 수 없다.
const NATIVE_HOST_SOURCE = '/^(expo|expo-modules-core|react-native)(\\u002F|$)/';
const NATIVE_HOST_DEEP_SOURCE = '/^(expo-modules-core|react-native)\\u002F/';
const NATIVE_ENTRY =
  '/^(NativeModulesProxy|TurboModuleRegistry|NativeModules|NativeUnimoduleProxy|nativeModuleProxy|__turboModuleProxy)$/';
// globalThis·global은 globalThis.fetch처럼 이름을 적어 꺼낼 때만 쓸 수 있다(변수에 담기·계산한 키 금지)
const GLOBAL_OBJECT = '/^(globalThis|global)$/';
const STATIC_MEMBER = "MemberExpression:not([computed=true][property.type!='Literal'])";
const NATIVE_ENTRY_MESSAGE =
  '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). 네이티브 모듈 객체(NativeModulesProxy, TurboModuleRegistry, NativeModules, 전역 expo)에 바로 접근할 수 없어요.';
const NATIVE_ENTRY_SYNTAX = [
  {
    selector: `:matches(ImportDeclaration[source.value=${NATIVE_HOST_SOURCE}] > :matches(ImportNamespaceSpecifier, ImportDefaultSpecifier, ImportSpecifier[imported.name='default'], ImportSpecifier[imported.value='default']), ExportNamedDeclaration[source.value=${NATIVE_HOST_SOURCE}] > :matches(ExportSpecifier[local.name='default'], ExportSpecifier[local.value='default']), ImportExpression[source.value=${NATIVE_HOST_SOURCE}], CallExpression[callee.name='require'][arguments.0.value=${NATIVE_HOST_SOURCE}], TSExternalModuleReference[expression.value=${NATIVE_HOST_SOURCE}], ExportAllDeclaration[source.value=${NATIVE_HOST_SOURCE}])`,
    message:
      '갤러리 업로드 금지 검사(core-beliefs 3)가 볼 수 있게, expo·expo-modules-core·react-native는 import { 이름 } from으로 필요한 것만 가져오세요.',
  },
  {
    selector: `:matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration)[source.value=${NATIVE_HOST_DEEP_SOURCE}]`,
    message:
      '갤러리 업로드 금지 검사(core-beliefs 3)가 볼 수 있게, expo-modules-core·react-native의 내부 파일은 불러올 수 없어요.',
  },
  {
    selector: `:matches(Identifier[name=${NATIVE_ENTRY}], Literal[value=${NATIVE_ENTRY}], TemplateElement[value.raw=${NATIVE_ENTRY}], MemberExpression[property.name='expo'][computed=false], MemberExpression[property.value='expo'], ObjectPattern > Property > Identifier.key[name='expo'])`,
    message: NATIVE_ENTRY_MESSAGE,
  },
  {
    selector: `Identifier[name=${GLOBAL_OBJECT}]:not(${STATIC_MEMBER} > Identifier.object, ${STATIC_MEMBER} > TSAsExpression.object > Identifier.expression, MemberExpression[computed=false] > Identifier.property, ObjectExpression > Property[computed=false] > Identifier.key, TSModuleDeclaration > Identifier.id, TSTypeQuery > Identifier)`,
    message:
      '갤러리 업로드 금지 검사(core-beliefs 3)가 볼 수 있게, globalThis는 globalThis.fetch처럼 이름을 적어 꺼낼 때만 쓸 수 있어요.',
  },
];
// 전역 expo(expo.modules)는 같은 이름의 지역 변수와 구분해야 하므로 no-restricted-globals로 막는다.
const NATIVE_ENTRY_GLOBALS = [{ name: 'expo', message: NATIVE_ENTRY_MESSAGE }];
const galleryLoadSyntax = (modules, nativeModules) => {
  const source = `/^(${modules.join('|')})(\\u002F|$)/`;
  const message = `${GALLERY_IMPORT_MESSAGE} 동적 import나 require로도 불러올 수 없어요.`;
  const nativeName = `/^(${nativeModules.join('|')})/`;
  return [
    // 로더 호출만이 아니라 NativeModulesProxy.X, globalThis.expo.modules.X, TurboModuleRegistry.get('X')처럼
    // 모듈 객체에 바로 닿는 길도 있으므로 모듈 이름(문자열·식별자·템플릿) 자체를 막는다.
    // 이름이 ExpoMediaLibrary로 시작하는 모듈(ExpoMediaLibraryNext 포함)도 같은 기능이다.
    {
      selector: `:matches(Literal[value=${nativeName}], Identifier[name=${nativeName}], TemplateElement[value.raw=${nativeName}])`,
      message: `${GALLERY_IMPORT_MESSAGE} 네이티브 모듈 이름으로도 불러올 수 없어요.`,
    },
    {
      selector: `${NATIVE_LOADER_CALL}[arguments.0.type!='Literal']`,
      message:
        '갤러리 업로드 금지 검사(core-beliefs 3)가 모듈 이름을 볼 수 있게, 네이티브 모듈 이름은 따옴표 문자열로 쓰세요.',
    },
    {
      // 별칭이면 로더 이름 검사를 비켜 간다
      selector: `ImportSpecifier[imported.name=${NATIVE_LOADER}][local.name!=${NATIVE_LOADER}]`,
      message:
        '갤러리 업로드 금지 검사(core-beliefs 3)가 볼 수 있게, 네이티브 모듈 로더는 이름을 바꿔 import할 수 없어요.',
    },
    {
      selector: NATIVE_LOADER_ELSEWHERE,
      message:
        '갤러리 업로드 금지 검사(core-beliefs 3)가 볼 수 있게, 네이티브 모듈 로더는 requireNativeModule(...)처럼 바로 호출해서만 쓰세요.',
    },
    ...NATIVE_ENTRY_SYNTAX,
    { selector: `ImportExpression[source.value=${source}]`, message },
    { selector: `CallExpression[callee.name='require'][arguments.0.value=${source}]`, message },
    // 템플릿 문자열·이어 붙이기·변수로 이름을 숨기면 위 검사가 볼 수 없다. Metro는 이런 상수도 계산해 번들에 넣는다.
    { selector: "ImportExpression[source.type!='Literal']", message: DYNAMIC_SOURCE_MESSAGE },
    {
      selector: "CallExpression[callee.name='require'][arguments.0.type!='Literal']",
      message: DYNAMIC_SOURCE_MESSAGE,
    },
  ];
};
const MEDIA_LIBRARY_LOAD_SYNTAX = galleryLoadSyntax(['expo-media-library'], ['ExpoMediaLibrary']);
const GALLERY_LOAD_SYNTAX = galleryLoadSyntax(
  GALLERY_MODULES.filter((m) => !m.endsWith('/*')),
  ['ExpoMediaLibrary', 'ExponentImagePicker', 'ExpoDocumentPicker'],
);
const PICK_FILE_SYNTAX = {
  selector: "MemberExpression[property.name='pickFileAsync']",
  message: '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). 갤러리·파일 선택 함수는 쓸 수 없어요.',
};
// #88: 하루 영상 저장 파일과, 거기서 허용하는 쓰기 API(사진 앱에 추가, 쓰기 전용 권한 요청)
const MEDIA_SAVE_FILE = 'src/features/reel/merge/native-deps.ts';
const MEDIA_SAVE_IMPORTS = ['Asset', 'requestPermissionsAsync'];
const MEDIA_READ_METHODS = [
  'getAlbums',
  'getAssets',
  'getUri',
  'getInfo',
  'getExif',
  'getLocation',
  'getLivePhotoVideoUri',
];
// SOC-R8: 글씨는 큰 글씨 모드 배율과 상한을 적용하는 AppText로만 쓴다.
const TEXT_IMPORT_PATH = {
  name: 'react-native',
  importNames: ['Text'],
  message: "글씨는 '@/components/ui'의 AppText를 쓰세요(큰 글씨 모드 SOC-R8)",
};

// core-beliefs 14, M6-T12: 화면 파일은 색을 역할 토큰으로, 안내는 useNotice로 쓴다.
// src/lib/theme(토큰 정의)는 대상이 아니다. 같은 no-restricted-syntax를 쓰는 블록이 덮어쓰므로 각 블록에 함께 둔다.
const SCREEN_FILES = ['app/**/*.tsx', 'components/**/*.tsx', 'src/features/**/*.tsx'];
const SCREEN_SYNTAX = [
  {
    selector: 'Literal[value=/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
    message:
      '색은 src/lib/theme의 역할 토큰(colors.*)을 쓰세요. 새 색이 필요하면 src/lib/theme/colors.ts에 역할로 더하고 대비 테스트를 통과시키세요.',
  },
  {
    selector:
      "CallExpression[callee.object.name='Alert'][callee.property.name='alert']:not(:has(Property[key.name='style'][value.value=/^(destructive|cancel)$/]))",
    message:
      '안내용 팝업 대신 components/notice.tsx의 useNotice().show를 쓰세요. 삭제·나가기처럼 고르는 확인만 Alert.alert(버튼 style destructive 또는 cancel)를 씁니다.',
  },
];
// core-beliefs 3, REC-R1: 기록 쪽(갤러리·파일 선택 모듈 금지)
const GALLERY_AREAS = [
  'src/features/records',
  'src/features/challenges',
  'src/features/challenge-tab',
  'src/features/reel',
  'app/(modals)/record',
];

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    ignores: ['node_modules/**', '.expo/**', 'dist/**', 'ios/**', 'android/**', 'assets/**', 'docs/**', '.claude/**'],
  },
  {
    // #313: scripts/lint-rules.test.ts가 잠깐 만들었다 지우는 임시 폴더. `eslint .`이 읽다가 ENOENT로 실패하지 않게 뺀다.
    // 그 테스트는 --no-ignore로 이 경로를 검사한다. 보안 규칙을 비켜 가는 길이 되지 않게 와일드카드 없이 이름만 적는다.
    ignores: [
      'src/features/zz-lint-a/**',
      'src/features/zz-lint-b/**',
      'src/features/zz-lint-c/**',
      'src/lib/zz-lint/**',
    ],
  },
  {
    settings: {
      'import/resolver': {
        typescript: { project: path.join(__dirname, 'tsconfig.json') },
        node: true,
      },
    },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: false }],
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: './src/lib',
              from: './src/features',
              message:
                'src/lib는 features를 import할 수 없어요. 공용 코드만 두고, 기능 코드는 src/features로 옮기세요.',
            },
            {
              target: './src',
              from: './app',
              message: 'src는 app/(화면)을 import할 수 없어요. 필요한 로직을 src/features 또는 src/lib로 옮기세요.',
            },
            ...featureZones,
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/no-explicit-any': ['error'] },
  },
  {
    // core-beliefs 3, #133: 사진 앱을 읽는 expo-media-library는 모든 코드에서 금지한다.
    // 아래 블록들이 같은 규칙을 덮어쓰므로 각 블록에도 이 금지를 함께 둔다. 예외는 하루 영상 저장 파일(MEDIA_SAVE_FILE)뿐이다.
    files: ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
    // 이 설정 파일과 그 테스트는 막을 모듈 이름을 적어야 하고, 앱 번들에 들어가지 않는다(#142)
    ignores: ['eslint.config.js', 'scripts/lint-rules.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [MEDIA_LIBRARY_PATTERN] }],
      'no-restricted-syntax': ['error', ...MEDIA_LIBRARY_LOAD_SYNTAX],
      'no-restricted-globals': ['error', ...NATIVE_ENTRY_GLOBALS],
    },
  },
  {
    // SOC-R8: 글씨는 큰 글씨 모드 배율과 상한을 적용하는 AppText로만 쓴다.
    // 위 블록을 덮어쓰므로 expo-media-library 금지(#133)도 함께 둔다.
    files: ['app/**/*.{ts,tsx}', 'src/features/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { paths: [TEXT_IMPORT_PATH], patterns: [MEDIA_LIBRARY_PATTERN] }] },
  },
  {
    // core-beliefs 14: 화면 파일의 hex 색·안내용 팝업 금지. 위 전체 블록을 덮어쓰므로 expo-media-library 금지(#133)도 함께 둔다.
    files: SCREEN_FILES,
    rules: { 'no-restricted-syntax': ['error', ...MEDIA_LIBRARY_LOAD_SYNTAX, ...SCREEN_SYNTAX] },
  },
  {
    // core-beliefs 3, REC-R1: 영상은 앱 카메라로만 찍는다. 기록 쪽에서는 갤러리·파일 선택 모듈을 import할 수 없다.
    // auth(프로필 사진 고르기, AUTH-R5)는 이 목록에 없어서 허용된다.
    files: GALLERY_AREAS.map((d) => `${d}/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}`),
    rules: {
      // 위 블록과 겹치는 파일은 이 설정이 덮어쓰므로 Text 금지(SOC-R8)도 함께 둔다.
      'no-restricted-imports': [
        'error',
        { paths: [TEXT_IMPORT_PATH], patterns: [{ group: GALLERY_MODULES, message: GALLERY_IMPORT_MESSAGE }] },
      ],
      'no-restricted-syntax': ['error', PICK_FILE_SYNTAX, ...GALLERY_LOAD_SYNTAX],
    },
  },
  {
    // core-beliefs 14: 기록 쪽 화면 파일은 바로 위 블록이 no-restricted-syntax를 덮어쓰므로 화면 규칙을 다시 더한다.
    files: GALLERY_AREAS.map((d) => `${d}/**/*.tsx`),
    rules: { 'no-restricted-syntax': ['error', PICK_FILE_SYNTAX, ...GALLERY_LOAD_SYNTAX, ...SCREEN_SYNTAX] },
  },
  {
    // #88, REEL-R6: 하루 영상을 사진 앱에 "저장"하는 파일만 expo-media-library의 쓰기 API를 쓸 수 있다.
    // 읽기 API(Query, Album, getAssetsAsync 등)와 namespace import, id로 기존 사진을 여는 new Asset(id),
    // Asset 별칭 import, 앨범·사진을 읽는 인스턴스 메서드(MEDIA_READ_METHODS)는 에러다.
    files: [MEDIA_SAVE_FILE],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          // 위 블록들을 덮어쓰므로 Text 금지(SOC-R8)도 함께 둔다.
          paths: [
            TEXT_IMPORT_PATH,
            {
              name: 'expo-media-library',
              allowImportNames: MEDIA_SAVE_IMPORTS,
              message: `${GALLERY_IMPORT_MESSAGE} 하루 영상 저장에는 ${MEDIA_SAVE_IMPORTS.join(', ')}만 쓸 수 있어요.`,
            },
          ],
          patterns: [
            { group: GALLERY_MODULES.filter((m) => m !== 'expo-media-library'), message: GALLERY_IMPORT_MESSAGE },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        PICK_FILE_SYNTAX,
        ...GALLERY_LOAD_SYNTAX,
        {
          // allowImportNames가 있으면 no-restricted-imports가 import x = require('expo-media-library')를 놓친다(#134)
          selector: "TSExternalModuleReference[expression.value='expo-media-library']",
          message: `${GALLERY_IMPORT_MESSAGE} 하루 영상 저장에는 ${MEDIA_SAVE_IMPORTS.join(', ')}만 쓸 수 있어요.`,
        },
        {
          selector: "NewExpression[callee.name='Asset']",
          message:
            '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). 갤러리의 사진을 id로 열 수 없어요.',
        },
        {
          // 허용한 Asset에서 앨범·다른 사진으로 건너가거나 사진 내용을 읽는 메서드
          selector: `CallExpression[callee.property.name=/^(${MEDIA_READ_METHODS.join('|')})$/]`,
          message:
            '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). 사진 앱의 사진·앨범을 읽을 수 없어요.',
        },
        {
          // 별칭이면 new Asset(id) 검사를 비켜 간다
          selector: "ImportSpecifier[imported.name='Asset'][local.name!='Asset']",
          message:
            '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). Asset은 이름을 바꿔 import할 수 없어요.',
        },
      ],
    },
  },
  {
    // Node에서 도는 설정 파일
    files: ['*.config.js', 'scripts/**/*.js'],
    languageOptions: { globals: { __dirname: 'readonly', require: 'readonly', module: 'writable' } },
  },
]);

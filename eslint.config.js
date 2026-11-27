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

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    ignores: ['node_modules/**', '.expo/**', 'dist/**', 'ios/**', 'android/**', 'assets/**', 'docs/**', '.claude/**'],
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
    // SOC-R8: 글씨는 큰 글씨 모드 배율과 상한을 적용하는 AppText로만 쓴다.
    files: ['app/**/*.{ts,tsx}', 'src/features/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { paths: [TEXT_IMPORT_PATH] }] },
  },
  {
    // core-beliefs 3, REC-R1: 영상은 앱 카메라로만 찍는다. 기록 쪽에서는 갤러리·파일 선택 모듈을 import할 수 없다.
    // auth(프로필 사진 고르기, AUTH-R5)는 이 목록에 없어서 허용된다.
    files: [
      'src/features/records/**/*.{ts,tsx}',
      'src/features/challenges/**/*.{ts,tsx}',
      'src/features/challenge-tab/**/*.{ts,tsx}',
      'src/features/reel/**/*.{ts,tsx}',
      'app/(modals)/record/**/*.{ts,tsx}',
    ],
    rules: {
      // 위 블록과 겹치는 파일은 이 설정이 덮어쓰므로 Text 금지(SOC-R8)도 함께 둔다.
      'no-restricted-imports': [
        'error',
        { paths: [TEXT_IMPORT_PATH], patterns: [{ group: GALLERY_MODULES, message: GALLERY_IMPORT_MESSAGE }] },
      ],
      'no-restricted-syntax': ['error', PICK_FILE_SYNTAX],
    },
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

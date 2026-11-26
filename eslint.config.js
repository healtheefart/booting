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
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['Text'],
              message: "글씨는 '@/components/ui'의 AppText를 쓰세요(큰 글씨 모드 SOC-R8)",
            },
          ],
        },
      ],
    },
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
      'no-restricted-imports': [
        'error',
        {
          // 위 블록과 겹치는 파일은 이 설정이 덮어쓰므로 Text 금지(SOC-R8)도 함께 둔다.
          paths: [
            {
              name: 'react-native',
              importNames: ['Text'],
              message: "글씨는 '@/components/ui'의 AppText를 쓰세요(큰 글씨 모드 SOC-R8)",
            },
          ],
          patterns: [
            {
              group: [
                'expo-image-picker',
                'expo-image-picker/*',
                'expo-media-library',
                'expo-media-library/*',
                'expo-document-picker',
                'expo-document-picker/*',
              ],
              message:
                '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). 갤러리·파일 선택 모듈은 쓸 수 없어요.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='pickFileAsync']",
          message:
            '기록은 앱 카메라로만 찍어요(갤러리 업로드 금지, core-beliefs 3). 갤러리·파일 선택 함수는 쓸 수 없어요.',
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

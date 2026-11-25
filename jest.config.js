/**
 * 앱 순수 로직 테스트. DB 테스트는 jest.db.config.js
 * supabase/ 아래에서는 Edge Function 공용 순수 모듈(supabase/functions/_shared)만 여기서 돈다.
 */
module.exports = {
  preset: 'jest-expo',
  // 하네스 테스트(scripts/harness)는 node --test로 돈다(npm run test:harness)
  testPathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/supabase/(?!functions/_shared/)',
    '<rootDir>/.claude/',
    '<rootDir>/scripts/harness/',
    // 작업 기록 폴더(커밋 안 하는 보관 파일)는 테스트 대상이 아니다
    '<rootDir>/.superpowers/',
  ],
  // 줄 커버리지 기준은 2026-11-25 측정값(98.91%)의 내림. 계획 "결정 기록" 참고
  collectCoverageFrom: ['src/features/**/*.ts', 'src/lib/**/*.ts', 'supabase/functions/_shared/**/*.ts'],
  coverageThreshold: { global: { lines: 98 } },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // Deno식 `.ts` 확장자 import(`./auth.ts`)를 Jest 해석기에 맞춘다
    '^(\\.{1,2}/.*)\\.ts$': '$1',
  },
};

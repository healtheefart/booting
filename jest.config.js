/**
 * 앱 순수 로직 테스트. DB 테스트는 jest.db.config.js
 * supabase/ 아래에서는 Edge Function 공용 순수 모듈(supabase/functions/_shared)만 여기서 돈다.
 */
module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/supabase/(?!functions/_shared/)', '<rootDir>/.claude/'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // Deno식 `.ts` 확장자 import(`./auth.ts`)를 Jest 해석기에 맞춘다
    '^(\\.{1,2}/.*)\\.ts$': '$1',
  },
};

/** 앱 순수 로직 테스트. DB 테스트는 jest.db.config.js */
module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/supabase/', '<rootDir>/.claude/'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
};

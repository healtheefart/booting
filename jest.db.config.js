/** DB 테스트(test:db). PGlite 위에 supabase/migrations를 그대로 적용해 RLS·트리거·RPC를 검증한다. */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/supabase/tests'],
  testMatch: ['<rootDir>/supabase/tests/**/*.test.ts'],
  transform: {
    '^.+\.ts$': [
      'ts-jest',
      {
        // 타입 검사는 `npm run typecheck`가 한다. 여기서는 변환만 한다.
        tsconfig: {
          module: 'commonjs',
          target: 'es2022',
          esModuleInterop: true,
          resolveJsonModule: true,
          isolatedModules: true,
          rootDir: __dirname,
        },
      },
    ],
  },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  testTimeout: 60000,
};

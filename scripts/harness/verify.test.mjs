import { test } from 'node:test';
import assert from 'node:assert/strict';
import { untestedChanges, isTestFile, checksFor } from './verify.mjs';

test('untestedChanges flags src change without test', () => {
  assert.deepEqual(untestedChanges(['src/features/care/logic.ts']), ['src/features/care/logic.ts']);
});

test('untestedChanges passes when a test changed', () => {
  assert.deepEqual(untestedChanges(['src/features/care/logic.ts', 'src/features/care/logic.test.ts']), []);
});

test('untestedChanges ignores exempt', () => {
  assert.deepEqual(untestedChanges(['app/(tabs)/index.tsx', 'src/lib/x.d.ts', 'docs/a.md']), []);
});

test('untestedChanges flags supabase migration but not types or config', () => {
  assert.deepEqual(
    untestedChanges(['supabase/migrations/1.sql', 'src/features/care/types.ts', 'supabase/config.json', 'README.md']),
    ['supabase/migrations/1.sql'],
  );
});

test('isTestFile recognizes test files and db tests', () => {
  assert.equal(isTestFile('src/a.test.ts'), true);
  assert.equal(isTestFile('src/a.test.tsx'), true);
  assert.equal(isTestFile('scripts/harness/x.test.mjs'), true);
  assert.equal(isTestFile('supabase/tests/rls.sql'), true);
  assert.equal(isTestFile('src/a.ts'), false);
});

test('checksFor fast runs test:db only when supabase staged', () => {
  const names = (staged) => checksFor('fast', { staged }).map((c) => c.name);
  assert.deepEqual(names(['docs/a.md']), ['lint:staged', 'typecheck']);
  assert.deepEqual(names(['supabase/migrations/1.sql']), ['lint:staged', 'typecheck', 'test:db']);
});

test('checksFor fast passes staged ts files to related jest', () => {
  const t = checksFor('fast', { staged: ['a.md', 'src/a.ts', 'app/b.tsx'] }).find((c) => c.name === 'test');
  assert.equal(t.cmd, 'npx');
  assert.deepEqual(t.args, ['jest', '--bail', '--findRelatedTests', 'src/a.ts', 'app/b.tsx', '--passWithNoTests']);
});

test('checksFor full includes harness tests and gates', () => {
  const checks = checksFor('full', { staged: [] });
  assert.deepEqual(
    checks.map((c) => c.name),
    ['lint', 'typecheck', 'test', 'test:db', 'test:harness', 'security-gate', 'gate-check', 'untested'],
  );
  const harness = checks.find((c) => c.name === 'test:harness');
  assert.deepEqual(harness.args, ['--test', 'scripts/harness/**/*.test.mjs', '.claude/hooks/*.test.mjs']);
  assert.deepEqual(checks.find((c) => c.name === 'untested').args, ['origin/main']);
  assert.deepEqual(checks.find((c) => c.name === 'test').args, ['jest', '--ci', '--coverage']);
});

test('checksFor full uses given base', () => {
  const checks = checksFor('full', { staged: [], base: 'HEAD~1' });
  assert.deepEqual(checks.find((c) => c.name === 'untested').args, ['HEAD~1']);
  assert.ok(checks.find((c) => c.name === 'security-gate').args.includes('HEAD~1'));
});

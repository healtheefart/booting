import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { untestedChanges, isTestFile, checksFor, main } from './verify.mjs';
import { run } from './lib/exec.mjs';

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
    ['lint', 'typecheck', 'test', 'test:db', 'test:harness', 'security-gate', 'gate-check', 'risk-scan', 'untested'],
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

// --- CLI(main) 동작 ---

function tempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'verify-'));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(dir, 'a.md'), '# a\n');
  git('add', 'a.md');
  git('commit', '-q', '-m', 'init');
  return dir;
}

/** git만 진짜로 돌리고 나머지 명령은 calls에 적은 뒤 fail에 든 이름이면 실패로 돌려준다. */
function harness(fail = []) {
  const calls = [];
  const io = { out: '', err: '' };
  const runner = (cmd, args, opts) => {
    if (cmd === 'git') return run(cmd, args, opts);
    calls.push([cmd, ...args].join(' '));
    const bad = fail.some((f) => args.includes(f));
    return { status: bad ? 1 : 0, stdout: '', stderr: bad ? `가짜 실패 ${args.join(' ')}` : '' };
  };
  const deps = { runner, out: (s) => (io.out += s), err: (s) => (io.err += s) };
  return { calls, io, deps };
}

test('main skips gate scripts that do not exist yet', (t) => {
  const dir = tempRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = harness();
  const code = main(['--root', dir, '--base', 'HEAD'], h.deps);
  assert.equal(code, 0);
  assert.match(h.io.out, /^건너뜀 security-gate$/m);
  assert.match(h.io.out, /^건너뜀 gate-check$/m);
  assert.match(h.io.out, /^통과 untested$/m);
  assert.ok(!h.calls.some((c) => c.includes('security-gate')));
});

test('main runs gate script when it exists', (t) => {
  const dir = tempRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = harness();
  mkdirSync(join(dir, 'scripts/harness'), { recursive: true });
  writeFileSync(join(dir, 'scripts/harness/gate-check.mjs'), '');
  assert.equal(main(['--root', dir, '--base', 'HEAD'], h.deps), 0);
  assert.match(h.io.out, /^통과 gate-check$/m);
  assert.ok(
    h.calls.some((c) => c.startsWith('node scripts/harness/gate-check.mjs') && c.endsWith('--final --base HEAD')),
  );
});

/** risk-scan 스크립트가 있는 것처럼 꾸미고, 그 명령만 지정한 종료 코드로 답하는 runner를 쓴다. */
function riskHarness(dir, status) {
  mkdirSync(join(dir, 'scripts/harness'), { recursive: true });
  writeFileSync(join(dir, 'scripts/harness/risk-scan.mjs'), '');
  const io = { out: '', err: '' };
  const runner = (cmd, args, opts) => {
    if (cmd === 'git') return run(cmd, args, opts);
    const risk = args.some((a) => String(a).includes('risk-scan'));
    return { status: risk ? status : 0, stdout: risk ? '[sql-drop-policy] a.sql:1 사유\n' : '', stderr: '' };
  };
  return { io, deps: { runner, out: (s) => (io.out += s), err: (s) => (io.err += s) } };
}

test('main shows 사람 확인 for risk-scan exit 3 without failing', (t) => {
  const dir = tempRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = riskHarness(dir, 3);
  assert.equal(main(['--root', dir, '--base', 'HEAD'], h.deps), 0);
  assert.match(h.io.out, /^사람 확인 risk-scan$/m);
  assert.doesNotMatch(h.io.out, /^실패/m);
  assert.match(h.io.err, /sql-drop-policy/);
});

test('main fails on other risk-scan non-zero exits', (t) => {
  for (const status of [1, 2]) {
    const dir = tempRepo();
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const h = riskHarness(dir, status);
    assert.equal(main(['--root', dir, '--base', 'HEAD'], h.deps), 1, `status ${status}`);
    assert.match(h.io.out, /^실패 risk-scan$/m);
  }
});

test('main passes risk-scan exit 0', (t) => {
  const dir = tempRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = riskHarness(dir, 0);
  assert.equal(main(['--root', dir, '--base', 'HEAD'], h.deps), 0);
  assert.match(h.io.out, /^통과 risk-scan$/m);
});

test('main fails untested on unknown base', (t) => {
  const dir = tempRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = harness();
  const code = main(['--root', dir, '--base', 'no-such-ref'], h.deps);
  assert.equal(code, 1);
  assert.match(h.io.out, /^실패 untested$/m);
  assert.match(h.io.err, /git diff .*실패/);
});

test('main fast mode stops at first failure', (t) => {
  const dir = tempRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'b.ts'), 'export const b = 1;\n');
  spawnSync('git', ['add', 'b.ts'], { cwd: dir });
  const h = harness(['lint-staged']);
  const code = main(['--fast', '--staged', '--root', dir], h.deps);
  assert.equal(code, 1);
  assert.equal(h.io.out, '실패 lint:staged\n');
  assert.deepEqual(h.calls, ['npx lint-staged']);
  assert.match(h.io.err, /가짜 실패 lint-staged/);
});

test('main full mode runs every check after a failure', (t) => {
  const dir = tempRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = harness(['lint']);
  assert.equal(main(['--root', dir, '--base', 'HEAD'], h.deps), 1);
  assert.match(h.io.out, /^실패 lint$/m);
  assert.match(h.io.out, /^통과 typecheck$/m);
  assert.match(h.io.out, /^통과 untested$/m);
});

test('main rejects bad arguments as 실패 verify', () => {
  for (const argv of [['--nope'], ['--root'], ['--base'], ['--root', '--fast'], ['--base', '--staged']]) {
    const h = harness();
    assert.equal(main(argv, h.deps), 1, argv.join(' '));
    assert.equal(h.io.out, '실패 verify\n', argv.join(' '));
    assert.ok(h.io.err.length > 0, argv.join(' '));
    assert.deepEqual(h.calls, [], argv.join(' '));
  }
});

test('main reports git failure for staged list as 실패 verify', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'verify-nogit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = harness();
  assert.equal(main(['--fast', '--staged', '--root', dir], h.deps), 1);
  assert.equal(h.io.out, '실패 verify\n');
  assert.match(h.io.err, /git diff .*실패/);
});

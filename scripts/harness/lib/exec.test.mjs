import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ghJson, run, quoteWinArg } from './exec.mjs';

test('ghJson throws on nonzero', () => {
  const r = () => ({ status: 1, stdout: '', stderr: 'boom\nmore' });
  assert.throws(() => ghJson(['issue', 'list'], r), /gh 조회 실패.*boom/);
});

test('ghJson throws on empty stdout', () => {
  const r = () => ({ status: 0, stdout: '  ', stderr: '' });
  assert.throws(() => ghJson(['x'], r), /gh 조회 실패/);
});

test('ghJson throws on invalid json', () => {
  const r = () => ({ status: 0, stdout: '{', stderr: '' });
  assert.throws(() => ghJson(['x'], r), /gh 조회 실패/);
});

test('ghJson parses json', () => {
  const r = () => ({ status: 0, stdout: '[1,2]', stderr: '' });
  assert.deepEqual(ghJson(['x'], r), [1, 2]);
});

test('run captures stdout and input', () => {
  const r = run(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { input: 'hi' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'hi');
});

test('run reports missing command as nonzero', () => {
  const r = run('definitely-not-a-command-xyz', []);
  assert.notEqual(r.status, 0);
});

test('quoteWinArg neutralizes metacharacters', () => {
  assert.equal(quoteWinArg('abc-1.2'), 'abc-1.2');
  assert.equal(quoteWinArg('a & b'), '"a & b"');
  assert.equal(quoteWinArg('a ^ <b> | (c) !d'), '"a ^ <b> | (c) !d"');
  assert.equal(quoteWinArg('my dir\\'), '"my dir\\\\"');
  assert.equal(quoteWinArg(''), '""');
  assert.throws(() => quoteWinArg('say "hi"'), /안전하지 않은/);
  assert.throws(() => quoteWinArg('x" & echo INJECTED & "'), /안전하지 않은/);
  assert.throws(() => quoteWinArg('50%'), /안전하지 않은/);
  assert.throws(() => quoteWinArg('a\nb'), /안전하지 않은/);
});

test('run does not execute injected commands via npm', { skip: process.platform !== 'win32' }, () => {
  assert.throws(() => run('npm', ['--version', 'x" & echo INJECTED & "']), /안전하지 않은/);
  const r = run('npm', ['--version', '& echo INJECTED']);
  assert.ok(!r.stdout.includes('INJECTED'));
});

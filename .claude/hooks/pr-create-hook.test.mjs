import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { prCreateCommand } from './pr-create-hook.mjs';

const HOOK = resolve(import.meta.dirname, 'pr-create-hook.mjs');

test('prCreateCommand detects create and body file', () => {
  assert.deepEqual(prCreateCommand('gh pr create --title "a b" --body-file body.md'), {
    isCreate: true,
    bodyFile: 'body.md',
  });
  assert.deepEqual(prCreateCommand('gh pr new -F "x y.md"'), { isCreate: true, bodyFile: 'x y.md' });
  assert.deepEqual(prCreateCommand('gh pr create --body-file=b.md && echo'), { isCreate: true, bodyFile: 'b.md' });
  assert.deepEqual(prCreateCommand('gh pr create'), { isCreate: true, bodyFile: null });
  assert.equal(prCreateCommand('gh pr view 3').isCreate, false);
});

test('prCreateCommand ignores heredoc text', () => {
  assert.equal(prCreateCommand('cat <<EOF\ngh pr create\nEOF').isCreate, false);
  assert.equal(prCreateCommand("echo @'\ngh pr create\n'@").isCreate, false);
});

function repo(branch) {
  const dir = mkdtempSync(join(tmpdir(), 'prhook-'));
  const git = (...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
  git('init', '-q');
  git('checkout', '-q', '-b', branch);
  return dir;
}
const hook = (dir, command) =>
  spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_input: { command }, cwd: dir }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
  });
const cleanup = (...dirs) => dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));

test('blocks create without body-file', () => {
  const dir = repo('m3/x');
  try {
    const r = hook(dir, 'gh pr create --title t');
    assert.equal(r.status, 2);
    assert.match(r.stderr, /'body-file' 단계에서 막았습니다/);
    assert.match(r.stderr, /--body-file/);
  } finally {
    cleanup(dir);
  }
});

test('blocks unreadable body-file', () => {
  const dir = repo('m3/x');
  try {
    const r = hook(dir, 'gh pr create --body-file nope.md');
    assert.equal(r.status, 2);
    assert.match(r.stderr, /'body-file'/);
  } finally {
    cleanup(dir);
  }
});

test('blocks at security-gate in a repo without plans', () => {
  const dir = repo('m3/x');
  try {
    writeFileSync(join(dir, 'b.md'), '## 사람 확인 필요\n없음\n');
    const r = hook(dir, 'gh pr create --body-file b.md');
    assert.equal(r.status, 2);
    assert.match(r.stderr, /'security-gate' 단계에서 막았습니다/);
  } finally {
    cleanup(dir);
  }
});

test('passes non-pr command and non-worker branch', () => {
  const dir = repo('m3/x');
  const dir2 = repo('harness/y');
  try {
    assert.equal(hook(dir, 'git status').status, 0);
    assert.equal(hook(dir2, 'gh pr create --title t').status, 0);
  } finally {
    cleanup(dir, dir2);
  }
});

test('prCreateCommand ignores gh pr create inside quotes', () => {
  assert.equal(prCreateCommand('git commit -m "docs: gh pr create 안내"').isCreate, false);
  assert.equal(prCreateCommand('echo "gh pr create"').isCreate, false);
  assert.equal(prCreateCommand('grep "gh pr create" x').isCreate, false);
  assert.equal(prCreateCommand('cd x && gh pr create --body-file b.md').isCreate, true);
});

test('prCreateCommand joins line continuations', () => {
  assert.equal(prCreateCommand('gh pr create \\n  --body-file b.md').bodyFile, 'b.md');
  assert.equal(prCreateCommand('gh pr create `\r\n  --body-file b.md').bodyFile, 'b.md');
});

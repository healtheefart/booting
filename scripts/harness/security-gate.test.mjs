import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkSecurity, planForBranch, main } from './security-gate.mjs';

const REVIEW = [
  '## 보안 검토',
  '',
  '| 위험 | 공격 시나리오 | 대응 | 위치 | 검증 테스트 |',
  '|---|---|---|---|---|',
  '| 다른 그룹 조회 | 타 그룹 사용자가 select | RLS 기존 | `0001.sql` | `rls.test` |',
].join('\n');
const confirm = (...verdicts) =>
  [
    '## 보안 확인',
    '',
    '| 위험 | 대응 전 | 대응 후 | 구현 | 테스트 | 판정 |',
    '|---|---|---|---|---|---|',
    ...verdicts.map((v) => `| r | b | a | f:1 | t | ${v} |`),
  ].join('\n');
const plan = (...parts) => ['# M1', '', '**단계:** M1', '', ...parts].join('\n');
const GOOD_COMMITS = ['docs(m1): 보안 검토 반영', 'feat(db): 스키마'];
const check = (over = {}) =>
  checkSecurity({ planText: plan(REVIEW), commits: GOOD_COMMITS, final: false, retro: false, ...over });

test('passes complete plan with review before feat', () => {
  assert.deepEqual(check(), []);
});

test('fails without 보안 검토 section or columns', () => {
  assert.equal(check({ planText: plan('## 다른 절') }).length, 1);
  const noCol = plan('## 보안 검토\n\n| 위험 | 대응 |\n|---|---|\n| a | b |');
  assert.match(check({ planText: noCol })[0], /공격 시나리오/);
});

test('fails when review commit after first feat', () => {
  const p = check({ commits: ['feat(db): 스키마', 'docs(m1): 보안 검토 반영'] });
  assert.match(p[0], /첫 `feat\(`/);
  assert.equal(check({ commits: ['feat(db): x'] }).length, 1);
});

test('retro branch skips commit order', () => {
  assert.deepEqual(check({ commits: ['feat(db): x'], retro: true }), []);
});

test('fails on 누락 verdict', () => {
  const p = check({ planText: plan(REVIEW, confirm('구현됨', '누락')) });
  assert.equal(p.length, 1);
  assert.match(p[0], /2번째 행.*누락/);
});

test('fails on 미룸 without reason', () => {
  assert.equal(check({ planText: plan(REVIEW, confirm('미룸')) }).length, 1);
  assert.equal(check({ planText: plan(REVIEW, confirm('미룸:  ')) }).length, 1);
});

test('passes 미룸: 기기 필요', () => {
  assert.deepEqual(check({ planText: plan(REVIEW, confirm('미룸: 기기 필요', '**구현됨**')) }), []);
});

test('final requires 보안 확인 section', () => {
  assert.equal(check({ final: true }).length, 1);
  assert.deepEqual(check({ final: true, planText: plan(REVIEW, confirm('구현됨')) }), []);
});

test('ignores 보안 확인 inside fences and accepts CRLF', () => {
  const fenced = plan(REVIEW, '```\n## 보안 확인\n```');
  assert.equal(check({ final: true, planText: fenced }).length, 1);
  assert.deepEqual(check({ planText: plan(REVIEW, confirm('구현됨')).replace(/\n/g, '\r\n') }), []);
});

test('pr body needs 보안 section', () => {
  assert.equal(check({ prBody: '## 요약\n x' }).length, 1);
  assert.deepEqual(check({ prBody: '## 보안\n없음' }), []);
});

test('planForBranch finds plan by 단계 header', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sg-plans-'));
  try {
    writeFileSync(join(dir, 'a.md'), '# a\n\n**단계:** M1\n');
    writeFileSync(join(dir, 'b.md'), '# b\r\n\r\n**단계:** M2\r\n');
    assert.equal(planForBranch('m2/foo', dir), join(dir, 'b.md'));
    assert.equal(planForBranch('m1/foo', dir), join(dir, 'a.md'));
    assert.equal(planForBranch('m3/foo', dir), null);
    assert.equal(planForBranch('harness/x', dir), null);
    assert.equal(planForBranch('m1/x', join(dir, 'none')), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- CLI(임시 git 저장소) ----
function repo(branch, commits, planText = plan(REVIEW)) {
  const dir = mkdtempSync(join(tmpdir(), 'sg-repo-'));
  const git = (...a) => {
    const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  git('config', 'commit.gpgsign', 'false');
  mkdirSync(join(dir, 'docs', 'superpowers', 'plans'), { recursive: true });
  writeFileSync(join(dir, 'docs', 'superpowers', 'plans', 'm1.md'), planText);
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  git('checkout', '-q', '-b', branch);
  for (const c of commits) git('commit', '-q', '--allow-empty', '-m', c);
  return dir;
}
const cli = (argv, deps = {}) => {
  let o = '';
  let e = '';
  const code = main(argv, { out: (s) => (o += s), err: (s) => (e += s), ...deps });
  return { code, o, e };
};

test('cli passes on worker branch with good order', () => {
  const dir = repo('m1/core', GOOD_COMMITS);
  try {
    const r = cli(['--root', dir, '--base', 'main']);
    assert.deepEqual([r.code, r.o], [0, '통과 security-gate\n']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cli fails on bad order and when git base is unknown', () => {
  const dir = repo('m1/core', ['feat(db): x', 'docs(m1): 보안 검토 반영']);
  try {
    assert.equal(cli(['--root', dir, '--base', 'main']).code, 1);
    const r = cli(['--root', dir, '--base', 'nope']);
    assert.equal(r.code, 1);
    assert.match(r.e, /git log/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cli skips non-worker branch and fails when plan is missing', () => {
  const dir = repo('harness/x', []);
  const dir2 = repo('m9/x', GOOD_COMMITS);
  try {
    const r = cli(['--root', dir, '--base', 'main']);
    assert.deepEqual([r.code, /^건너뜀 security-gate \(/.test(r.o)], [0, true]);
    const r2 = cli(['--root', dir2, '--base', 'main']);
    assert.equal(r2.code, 1);
    assert.match(r2.e, /계획 파일/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(dir2, { recursive: true, force: true });
  }
});

test('fix branch checks only pr body', () => {
  const dir = repo('fix/12-bug', []);
  const gh = (body) => (cmd, args, o) =>
    cmd === 'gh'
      ? { status: 0, stdout: JSON.stringify({ body }), stderr: '' }
      : spawnSync(cmd, args, { ...o, encoding: 'utf8' });
  try {
    assert.equal(cli(['--root', dir, '--base', 'main']).code, 0);
    assert.equal(cli(['--root', dir, '--pr'], { runner: gh('## 보안\n없음') }).code, 0);
    assert.equal(cli(['--root', dir, '--pr'], { runner: gh('## 요약') }).code, 1);
    const bad = cli(['--root', dir, '--pr'], { runner: () => ({ status: 1, stdout: '', stderr: 'x' }) });
    assert.equal(bad.code, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pr lookup runs gh in --root', () => {
  const dir = repo('fix/12-bug', []);
  let ghCwd;
  const runner = (cmd, args, o) => {
    if (cmd !== 'gh') return spawnSync(cmd, args, { ...o, encoding: 'utf8' });
    ghCwd = o?.cwd;
    return { status: 0, stdout: JSON.stringify({ body: '## 보안\n없음' }), stderr: '' };
  };
  try {
    assert.equal(cli(['--root', dir, '--pr'], { runner }).code, 0);
    assert.equal(ghCwd, resolve(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cli argument errors exit 2', () => {
  assert.equal(cli(['--nope']).code, 2);
  assert.equal(cli(['--base']).code, 2);
});

#!/usr/bin/env node
// 품질 게이트 진입점(작업자·Codex·CI·커밋 훅 공용). Node 내장만 쓴다.
// 사용: node scripts/harness/verify.mjs [--fast] [--staged] [--root <경로>] [--base <ref>]
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { run } from './lib/exec.mjs';

/** 테스트 없이 바꿔도 되는 경로(CLAUDE.md "TDD 예외"). */
export const TDD_EXEMPT = [
  /^app\//,
  /^modules\//,
  /^components\//,
  /\.d\.ts$/,
  /^src\/.*\/types\.ts$/,
  /\.(json|config\.js)$/,
  /\.md$/,
];

export function isTestFile(p) {
  return /\.test\.(ts|tsx|mjs)$/.test(p) || /^supabase\/tests\//.test(p);
}

/** 테스트 없이 바뀐 src·supabase 코드 경로. 바뀐 파일에 테스트가 하나라도 있으면 빈 배열. */
export function untestedChanges(changed) {
  if (changed.some(isTestFile)) return [];
  return changed.filter((p) => /^(src|supabase)\//.test(p) && !TDD_EXEMPT.some((re) => re.test(p)));
}

const npmRun = (name, script, extra = []) => ({ name, cmd: 'npm', args: ['run', '-s', script, ...extra] });
const nodeScript = (name, script, args, extra = {}) => ({
  name,
  cmd: 'node',
  args: [script, ...args],
  requires: script,
  ...extra,
});

/** 모드별 검사 목록. cmd가 'internal'인 항목은 verify가 직접 판정한다. */
export function checksFor(mode, ctx) {
  const staged = ctx.staged ?? [];
  const base = ctx.base ?? 'origin/main';
  const root = ctx.root ?? '.';
  if (mode === 'fast') {
    const checks = [{ name: 'lint:staged', cmd: 'npx', args: ['lint-staged'] }, npmRun('typecheck', 'typecheck')];
    const ts = staged.filter((p) => /\.(ts|tsx)$/.test(p));
    if (ts.length) {
      checks.push({
        name: 'test',
        cmd: 'npx',
        args: ['jest', '--bail', '--findRelatedTests', ...ts, '--passWithNoTests'],
      });
    }
    if (staged.some((p) => p.startsWith('supabase/'))) checks.push(npmRun('test:db', 'test:db'));
    return checks;
  }
  return [
    npmRun('lint', 'lint'),
    npmRun('typecheck', 'typecheck'),
    { name: 'test', cmd: 'npx', args: ['jest', '--ci', '--coverage'] },
    npmRun('test:db', 'test:db', ['--', '--ci']),
    {
      name: 'test:harness',
      cmd: 'node',
      args: ['--test', 'scripts/harness/**/*.test.mjs', '.claude/hooks/*.test.mjs'],
    },
    nodeScript('security-gate', 'scripts/harness/security-gate.mjs', ['--root', root, '--base', base]),
    nodeScript('gate-check', 'scripts/harness/gate-check.mjs', ['--root', root, '--final', '--base', base]),
    // 종료 3(탐지)은 실패가 아니라 사람 확인 표시다.
    nodeScript('risk-scan', 'scripts/harness/risk-scan.mjs', ['--base', base], { humanExit: 3 }),
    { name: 'untested', cmd: 'internal', args: [base] },
  ];
}

function parseArgs(argv) {
  const o = { fast: false, staged: false, root: process.cwd(), base: 'origin/main' };
  const value = (i, flag) => {
    const v = argv[i];
    if (v === undefined || v.startsWith('--')) throw new Error(`${flag} 값이 없습니다`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--fast') o.fast = true;
    else if (a === '--staged') o.staged = true;
    else if (a === '--root') o.root = resolve(value(++i, a));
    else if (a === '--base') o.base = value(++i, a);
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  return o;
}

/** git으로 파일 목록을 얻는다. 실패하면 Error(닫힌 쪽 판정). */
function gitList(root, args, runner) {
  const r = runner('git', [...args, '-z'], { cwd: root });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} 실패: ${(r.stderr || '').trim().split(/\r?\n/)[0]}`);
  return r.stdout.split('\0').filter(Boolean);
}

const stagedFiles = (root, runner) => gitList(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], runner);

function runUntested(root, base, staged, runner) {
  const changed = [...new Set([...gitList(root, ['diff', '--name-only', `${base}...HEAD`], runner), ...staged])];
  const bad = untestedChanges(changed);
  if (!bad.length) return { ok: true, output: '' };
  return { ok: false, output: `테스트 파일 변경 없이 코드가 바뀌었습니다:\n${bad.map((p) => `  ${p}`).join('\n')}\n` };
}

function runCheck(check, root, staged, runner) {
  if (check.cmd === 'internal') return runUntested(root, check.args[0], staged, runner);
  const r = runner(check.cmd, check.args, { cwd: root });
  return { ok: r.status === 0, status: r.status, output: `${r.stdout}${r.stderr}` };
}

const defaultDeps = {
  runner: run,
  out: (s) => process.stdout.write(s),
  err: (s) => process.stderr.write(s),
};

/** CLI 본체. deps(runner·out·err)는 테스트에서 바꿔 끼운다. 종료 코드를 돌려준다. */
export function main(argv = process.argv.slice(2), deps = {}) {
  const { runner, out, err } = { ...defaultDeps, ...deps };
  let opts;
  let staged = [];
  try {
    opts = parseArgs(argv);
    if (opts.staged) staged = stagedFiles(opts.root, runner);
  } catch (e) {
    out('실패 verify\n');
    err(`${e.message}\n`);
    return 1;
  }
  const checks = checksFor(opts.fast ? 'fast' : 'full', { staged, base: opts.base, root: opts.root });
  let failed = 0;
  for (const check of checks) {
    if (check.requires && !existsSync(resolve(opts.root, check.requires))) {
      out(`건너뜀 ${check.name}\n`);
      continue;
    }
    let res;
    try {
      res = runCheck(check, opts.root, staged, runner);
    } catch (e) {
      res = { ok: false, output: `${e.message}\n` };
    }
    if (res.ok) {
      out(`통과 ${check.name}\n`);
      continue;
    }
    if (check.humanExit !== undefined && res.status === check.humanExit) {
      out(`사람 확인 ${check.name}\n`);
      err(res.output);
      continue;
    }
    failed++;
    out(`실패 ${check.name}\n`);
    err(res.output);
    if (opts.fast) break; // 커밋 훅은 첫 실패에서 멈춘다
  }
  return failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

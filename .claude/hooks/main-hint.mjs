#!/usr/bin/env node
// SessionStart 훅: 진행 중인 자율 진행 Run(legacy 아님, objective가 "부팅 자율 진행"으로 시작, terminalState가 released 아닌 작업자 있음)이
// 있으면 /main-session 안내 한 줄을 출력한다. 작업자 세션에서는 출력하지 않는다.
// 실패·시간 초과(전체 5초)·없음이면 아무것도 출력하지 않고, 항상 종료 0.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isWorkerSession } from './guard-harness.mjs';

export const HINT = '[부팅] 진행 중인 자율 작업이 있습니다. 이 세션을 메인 세션으로 쓰려면 /main-session 을 입력하세요.';
const OBJECTIVE_PREFIX = '부팅 자율 진행';
const BUDGET_MS = 5000;

/** 남은 시간 안에서만 명령을 돌리는 실행기. 시간이 다 되면 실패를 돌려준다. */
function budgetRunner(deadline) {
  return (cmd, args) => {
    const left = deadline - Date.now();
    if (left <= 0) return { status: 1, stdout: '', stderr: 'timeout' };
    const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: left });
    if (r.error) return { status: 1, stdout: '', stderr: String(r.error.message) };
    return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
}

/** orca `--json` 출력의 result. 실패면 null. */
function orcaResult(runner, args) {
  try {
    const r = runner('orca', args);
    if (r.status !== 0) return null;
    const j = JSON.parse(r.stdout);
    return j && j.ok === true && j.result ? j.result : null;
  } catch {
    return null;
  }
}

const isLegacy = (v) => v === true || v === 1 || v === '1' || v === 'true';

/** 풀려나지 않은 작업자가 있는 자율 진행 Run이 하나라도 있나. 조회 실패는 false. */
export function hasActiveRun(runner) {
  const runs = orcaResult(runner, ['orchestration', 'run-list', '--json'])?.runs;
  if (!Array.isArray(runs)) return false;
  for (const run of runs) {
    if (!run || isLegacy(run.legacy) || typeof run.id !== 'string') continue;
    if (!String(run.objective ?? '').startsWith(OBJECTIVE_PREFIX)) continue;
    const workers = orcaResult(runner, ['orchestration', 'worker-list', '--run', run.id, '--json'])?.workers;
    if (Array.isArray(workers) && workers.some((w) => w && w.terminalState !== 'released')) return true;
  }
  return false;
}

export function main({ runner, out, isWorker }) {
  try {
    if (isWorker()) return 0;
    if (hasActiveRun(runner)) out(`${HINT}\n`);
  } catch {
    // 안내는 부가 기능이다. 어떤 실패도 세션 시작을 막지 않는다.
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const runner = budgetRunner(Date.now() + BUDGET_MS);
  const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  main({ runner, out: (s) => process.stdout.write(s), isWorker: () => isWorkerSession(cwd, runner) });
  process.exitCode = 0;
}

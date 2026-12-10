#!/usr/bin/env node
// 작업자 worktree를 조정자가 독립 재검증한다(Node 내장만). 화면에는 항목별 한 줄만, 전체 출력은 로그 파일에 남긴다.
// 사용: node scripts/harness/coordinator-check.mjs <worktree> <branch>
// 종료: 0 모두 통과, 1 실패 있음, 4 재시도(CI 진행 중·충돌 여부 미확인, 다음에 다시), 3 사람 확인만 있음, 2 인자 오류.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run, ghJson } from './lib/exec.mjs';
import { plain, section, stripFences, table } from './lib/md.mjs';
import { extractGates } from './gate-check.mjs';
import { missingIssueRefs } from './issue-check.mjs';
import { listIssues } from './issues.mjs';
import { planForBranch } from './security-gate.mjs';

export const CHECKS = [
  'verify',
  'security-gate',
  'gate-check',
  'risk-scan',
  'pr',
  'issue-refs',
  'handoff',
  'tests',
  'fix-in',
  'branch',
  'clean',
];

/** 건너뜀이 정상일 수 없는 항목(허용 표시가 없으면 실패로 센다). */
const MUST_RUN = new Set(['verify', 'security-gate', 'gate-check', 'risk-scan', 'pr', 'issue-refs', 'branch', 'clean']);
/** mergeable·mergeStateStatus가 UNKNOWN이면 이 간격으로 이만큼 다시 조회한다. */
const UNKNOWN_RETRIES = 3;
const UNKNOWN_WAIT_MS = 3000;
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const oneLine = (s, max = 140) => {
  const t = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
const SCRIPT = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));

export function summarize(results, logPath) {
  return [...results.map((r) => `${r.status} ${r.name}: ${oneLine(r.reason)}`), `로그: ${logPath}`].join('\n');
}

/**
 * 실패(또는 허용되지 않은 건너뜀)가 있으면 1, 재시도(CI 진행 중·충돌 여부 미확인)가 있으면 4,
 * 사람 확인만 있으면 3, 아니면 0.
 */
export function exitCode(results) {
  const failed = results.some(
    (r) => r.status === '실패' || (r.status === '건너뜀' && !r.allowed && MUST_RUN.has(r.name)),
  );
  if (failed) return 1;
  if (results.some((r) => r.status === '재시도')) return 4;
  return results.some((r) => r.status === '사람 확인') ? 3 : 0;
}

/** 보안 확인 표(머리 줄 포함)의 테스트 칸에서 백틱 안 이름 중 파일 이름이 아닌 것을 최대 max개. */
export function sampleTestNames(securityConfirmTable, max = 3) {
  const [header = [], ...rows] = securityConfirmTable;
  const col = header.findIndex((h) => plain(h).includes('테스트'));
  if (col < 0) return [];
  const names = [];
  for (const row of rows) {
    for (const m of (row[col] ?? '').matchAll(/`([^`]+)`/g)) {
      const n = m[1].trim();
      if (n && !/\.(test\.)?(ts|tsx|mjs)$/.test(n) && !names.includes(n)) names.push(n);
    }
  }
  return names.slice(0, max);
}

const stageLabel = (stage) => `M${String(stage).replace(/^M/i, '')}`;
const labelName = (l) => (typeof l === 'string' ? l : (l?.name ?? ''));

/** 계획에서 `반영하지 않은 제안과 이유` 제목(깊이 무관) 아래 본문. */
function unadoptedSection(planText) {
  const ls = stripFences(planText).split('\n');
  const orig = planText.split(/\r?\n/);
  const start = ls.findIndex((l) => /^#{2,}[ \t]+반영하지 않은 제안과 이유[ \t]*\r?$/.test(l));
  if (start < 0) return '';
  const depth = /^#+/.exec(ls[start])[0].length;
  let end = ls.length;
  for (let i = start + 1; i < ls.length; i++) {
    const m = /^(#+)[ \t]/.exec(ls[i]);
    if (m && m[1].length <= depth) {
      end = i;
      break;
    }
  }
  return orig.slice(start + 1, end).join('\n');
}

/** 열린 `fix-in:M<N>` 이슈 중 PR `Closes #N`도 계획 "반영하지 않은 제안과 이유"의 `#N`도 없는 번호. */
export function fixInHandled(issues, prBody, planText, stage) {
  const want = `fix-in:${stageLabel(stage)}`;
  const closed = new Set(
    [...(prBody ?? '').matchAll(/\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)[ \t]*:?[ \t]+#(\d+)/gi)].map((m) =>
      Number(m[1]),
    ),
  );
  const noted = new Set([...unadoptedSection(planText ?? '').matchAll(/#(\d+)/g)].map((m) => Number(m[1])));
  return issues
    .filter((i) => String(i.state ?? 'OPEN').toUpperCase() === 'OPEN')
    .filter((i) => !Array.isArray(i.labels) || i.labels.some((l) => labelName(l) === want))
    .map((i) => i.number)
    .filter((n) => !closed.has(n) && !noted.has(n));
}

const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|sql|json)$/;
function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (TEXT_EXT.test(e.name)) yield p;
  }
}
// 테스트를 둘 수 있는 폴더(#324, #261). components·app·modules는 테스트 예외 폴더지만 테스트를 둘 수는 있다.
const TEST_DIRS = ['src', 'components', 'app', 'modules', 'supabase', 'scripts'];
/** worktree의 TEST_DIRS에서 문자열로 찾지 못한 이름들. */
function findMissing(root, names) {
  const missing = new Set(names);
  for (const d of TEST_DIRS) {
    for (const f of walk(join(root, d))) {
      if (!missing.size) return [];
      try {
        if (statSync(f).size > 2 * 1024 * 1024) continue;
        const text = readFileSync(f, 'utf8');
        for (const n of [...missing]) if (text.includes(n)) missing.delete(n);
      } catch {
        /* 읽을 수 없는 파일은 건너뜀 */
      }
    }
  }
  return [...missing];
}

const res = (name, status, reason, log = '', extra = {}) => ({ name, status, reason, log: log || reason, ...extra });

export function main(argv = process.argv.slice(2), deps = {}) {
  const d = {
    runner: run,
    out: (s) => process.stdout.write(s),
    err: (s) => process.stderr.write(s),
    now: () => new Date(),
    tmp: tmpdir(),
    write: writeFileSync,
    sleep: sleepSync,
    ...deps,
  };
  if (argv.length !== 2) {
    d.err('사용: coordinator-check.mjs <worktree> <branch>\n');
    return 2;
  }
  const wt = resolve(argv[0]);
  const branch = argv[1];
  const worker = /^m(\d+)\//.exec(branch);
  const isFix = branch.startsWith('fix/');
  const stage = worker ? Number(worker[1]) : null;
  const inWt = (c, a) => d.runner(c, a, { cwd: wt });
  const child = (script, args) => d.runner('node', [SCRIPT(script), '--root', wt, ...args], { cwd: wt });
  const firstLine = (s) => (s || '').split(/\r?\n/).find((l) => l.trim()) ?? '';
  const allOut = (r) => `${r.stdout || ''}${r.stderr ? `\n[stderr]\n${r.stderr}` : ''}`;

  /** 게이트 CLI(통과/건너뜀 규약) 결과를 항목으로. */
  const gate = (name, script, args, { skipOk = false } = {}) => {
    const r = child(script, args);
    const log = allOut(r);
    if (r.status !== 0) {
      return res(name, '실패', oneLine(firstLine(r.stderr) || firstLine(r.stdout) || `종료 코드 ${r.status}`), log);
    }
    const first = firstLine(r.stdout);
    if (first.startsWith('건너뜀')) {
      const why = oneLine(first.replace(/^건너뜀\s*/, ''));
      if (skipOk) return res(name, '건너뜀', why, log, { allowed: true });
      return res(name, '실패', `건너뜀(통과로 칠 수 없음): ${why}`, log);
    }
    return res(name, '통과', '게이트 통과', log);
  };

  const items = [];
  const push = (r) => items.push(r);

  // verify
  {
    const r = child('verify.mjs', ['--base', 'origin/main']);
    const lines = (r.stdout || '').split(/\r?\n/).filter(Boolean);
    const bad = lines.filter((l) => l.startsWith('실패')).map((l) => l.replace(/^실패\s*/, ''));
    const human = lines.filter((l) => l.startsWith('사람 확인')).length;
    if (r.status !== 0 || bad.length) {
      const why = bad.length
        ? `실패 ${bad.length}건: ${bad.join(', ')}`
        : oneLine(firstLine(r.stderr) || `종료 코드 ${r.status}`);
      push(res('verify', '실패', why, allOut(r)));
    } else {
      const ok = lines.filter((l) => l.startsWith('통과')).length;
      push(res('verify', '통과', `통과 ${ok}건${human ? `, 사람 확인 ${human}건` : ''}`, allOut(r)));
    }
  }
  push(gate('security-gate', 'security-gate.mjs', ['--final', '--pr']));
  push(gate('gate-check', 'gate-check.mjs', ['--final', '--issues'], { skipOk: isFix }));

  // risk-scan
  {
    const r = child('risk-scan.mjs', ['--base', 'origin/main']);
    if (r.status === 0) push(res('risk-scan', '통과', '위험 변경 탐지 없음', allOut(r)));
    else if (r.status === 3) {
      const reasons = (r.stdout || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !/조정자 판정|사람 승인/.test(l));
      const body = ['[risk-scan] 사람 확인이 필요한 변경', '', ...reasons.map((l) => `- ${l}`)].join('\n');
      const file = join(d.tmp, `risk-scan-comment-${d.now().getTime()}.md`);
      let log = allOut(r);
      try {
        d.write(file, `${body}\n`);
        const a = inWt('gh', ['pr', 'edit', branch, '--add-label', 'needs-human']);
        const c = inWt('gh', ['pr', 'comment', branch, '--body-file', file]);
        log += `\n[gh pr edit] ${a.status}\n[gh pr comment] ${c.status}`;
        if (a.status !== 0 || c.status !== 0) {
          push(res('risk-scan', '실패', `위험 변경 ${reasons.length}건 탐지, PR 표시(라벨·코멘트) 실패`, log));
        } else push(res('risk-scan', '사람 확인', `위험 변경 ${reasons.length}건: ${reasons[0] ?? ''}`, log));
      } catch (e) {
        push(res('risk-scan', '실패', `위험 변경 탐지, PR 표시 실패: ${e.message}`, log));
      }
    } else push(res('risk-scan', '실패', oneLine(firstLine(r.stderr) || `조회 실패(종료 ${r.status})`), allOut(r)));
  }

  // pr
  let prBody = null;
  try {
    const fields = 'number,state,headRefOid,mergeable,mergeStateStatus,statusCheckRollup,body';
    const view = () => ghJson(['pr', 'view', branch, '--json', fields], inWt);
    const unknown = (x) => x.mergeable === 'UNKNOWN' || x.mergeStateStatus === 'UNKNOWN';
    let p = view();
    for (let i = 0; i < UNKNOWN_RETRIES && unknown(p); i++) {
      d.sleep(UNKNOWN_WAIT_MS);
      p = view();
    }
    prBody = p.body ?? '';
    const problems = [];
    const retry = [];
    if (p.state !== 'OPEN') problems.push(`상태 ${p.state}`);
    const roll = Array.isArray(p.statusCheckRollup) ? p.statusCheckRollup : [];
    if (!roll.length) retry.push('CI 결과 0건(아직 등록 전일 수 있음)');
    // 진행 중: 결론이 비었고 끝나지 않은 검사(CheckRun), 또는 PENDING·EXPECTED 상태(StatusContext).
    const running = (c) =>
      'conclusion' in c || 'status' in c
        ? !c.conclusion && String(c.status ?? '').toUpperCase() !== 'COMPLETED'
        : ['PENDING', 'EXPECTED'].includes(String(c.state ?? '').toUpperCase());
    const inProgress = roll.filter(running);
    const notOk = roll.filter(
      (c) =>
        !running(c) && !['SUCCESS', 'SKIPPED', 'NEUTRAL'].includes(String(c.conclusion || c.state || '').toUpperCase()),
    );
    if (notOk.length) problems.push(`CI 미통과 ${notOk.length}건(${notOk.map((c) => c.name ?? c.context).join(', ')})`);
    if (inProgress.length) {
      retry.push(`CI 진행 중 ${inProgress.length}건(${inProgress.map((c) => c.name ?? c.context).join(', ')})`);
    }
    if (p.mergeable === 'CONFLICTING' || p.mergeStateStatus === 'DIRTY') problems.push('충돌 있음');
    else if (unknown(p)) {
      retry.push(
        `충돌 여부 미확인(mergeable ${p.mergeable}, mergeStateStatus ${p.mergeStateStatus}, ${UNKNOWN_RETRIES}번 다시 조회)`,
      );
    } else if (p.mergeable !== 'MERGEABLE') problems.push(`충돌 여부 미확인(${p.mergeable})`);
    const head = inWt('git', ['rev-parse', 'HEAD']);
    if (head.status !== 0 || (head.stdout || '').trim() !== p.headRefOid) {
      problems.push('PR 머리가 worktree HEAD와 다름(push 안 됨)');
    }
    const okReason = `#${p.number} 열림, CI 통과 ${roll.length}건, 충돌 없음`;
    const prLog = JSON.stringify({ ...p, body: undefined }, null, 2);
    if (problems.length) push(res('pr', '실패', [...problems, ...retry].join('; '), prLog));
    else if (retry.length) push(res('pr', '재시도', `${retry.join('; ')} — 다음 깨어날 때 다시`, prLog));
    else push(res('pr', '통과', okReason, prLog));
  } catch (e) {
    push(res('pr', '실패', oneLine(e.message), e.message));
  }

  // issue-refs: PR 본문에서 이슈 번호가 있어야 할 줄(issue-check)
  if (prBody === null) push(res('issue-refs', '실패', 'PR 본문 조회 실패로 확인 못함'));
  else {
    const missing = missingIssueRefs(prBody);
    push(
      res(
        'issue-refs',
        missing.length ? '실패' : '통과',
        missing.length ? `이슈 번호 없는 줄 ${missing.length}건: ${missing.join(' / ')}` : '이슈 번호 빠진 줄 없음',
        missing.join('\n'),
      ),
    );
  }

  // 계획 읽기
  let planText = null;
  let planProblem = null;
  if (worker) {
    const planPath = planForBranch(branch, join(wt, 'docs', 'superpowers', 'plans'));
    if (!planPath) planProblem = `브랜치 ${branch}의 계획 파일을 찾지 못함`;
    else planText = readFileSync(planPath, 'utf8');
  }
  const skipFix = (name) => res(name, '건너뜀', 'fix 브랜치는 계획이 없음', '', { allowed: true });
  const planFail = (name) => res(name, '실패', planProblem ?? '작업 브랜치가 아니라 계획이 없음');

  // handoff
  if (isFix) push(skipFix('handoff'));
  else if (planText === null) push(planFail('handoff'));
  else {
    const problems = [];
    if (section(planText, '보안 확인') === null) problems.push('`## 보안 확인` 절 없음');
    let gates = 0;
    try {
      gates = extractGates(planText, stage).length;
    } catch (e) {
      problems.push(oneLine(e.message));
    }
    if (gates > 0 && section(planText, 'HUMAN-GATE 상태') === null) {
      problems.push(`HUMAN-GATE ${gates}개인데 \`## HUMAN-GATE 상태\` 절 없음`);
    }
    push(
      res(
        'handoff',
        problems.length ? '실패' : '통과',
        problems.length ? problems.join('; ') : `보안 확인 절 있음, HUMAN-GATE ${gates}개`,
      ),
    );
  }

  // tests
  if (isFix) push(skipFix('tests'));
  else if (planText === null) push(planFail('tests'));
  else {
    const sec = section(planText, '보안 확인');
    const t = sec === null ? { header: [], rows: [] } : table(sec);
    const names = sampleTestNames([t.header, ...t.rows]);
    if (!names.length) push(res('tests', '실패', '`## 보안 확인` 표에서 테스트 이름을 찾지 못함'));
    else {
      const missing = findMissing(wt, names);
      const ok = `표본 ${names.length}개 모두 코드에 있음`;
      push(
        res(
          'tests',
          missing.length ? '실패' : '통과',
          missing.length ? `코드에 없는 테스트 이름: ${missing.join(', ')}` : ok,
          names.join('\n'),
        ),
      );
    }
  }

  // fix-in
  if (isFix) push(skipFix('fix-in'));
  else if (planText === null) push(planFail('fix-in'));
  else if (prBody === null) push(res('fix-in', '실패', 'PR 본문 조회 실패로 확인 못함'));
  else {
    try {
      const issues = listIssues(inWt, [`fix-in:M${stage}`]);
      const open = fixInHandled(issues, prBody, planText, stage);
      const why = open.length
        ? `처리 안 된 fix-in 이슈: ${open.map((n) => `#${n}`).join(', ')}`
        : 'fix-in 이슈 모두 처리됨';
      push(res('fix-in', open.length ? '실패' : '통과', why));
    } catch (e) {
      push(res('fix-in', '실패', oneLine(e.message), e.message));
    }
  }

  // branch
  {
    const b = inWt('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
    const cur = (b.stdout || '').trim();
    if (b.status !== 0 || !cur) push(res('branch', '실패', 'worktree 브랜치 조회 실패'));
    else if (cur !== branch) push(res('branch', '실패', `worktree 브랜치 ${cur}, 기대 ${branch}`));
    else if (!worker && !isFix) push(res('branch', '실패', `작업 브랜치 이름이 아님: ${branch}`));
    else push(res('branch', '통과', cur));
  }

  // clean: 커밋 안 된 변경이 있으면 PR과 검사한 트리가 다르다.
  {
    const s = inWt('git', ['-C', wt, 'status', '--porcelain']);
    const dirty = (s.stdout || '').split(/\r?\n/).filter((l) => l.trim());
    if (s.status !== 0) push(res('clean', '실패', oneLine(`git status 실패: ${firstLine(s.stderr)}`), allOut(s)));
    else if (dirty.length)
      push(res('clean', '실패', `커밋 안 된 변경 ${dirty.length}건: ${dirty.slice(0, 3).join(', ')}`, s.stdout));
    else push(res('clean', '통과', '커밋 안 된 변경 없음'));
  }

  const ordered = CHECKS.map((n) => items.find((r) => r.name === n));
  const stamp = d.now().toISOString().replace(/[:.]/g, '-');
  const logPath = join(d.tmp, `coordinator-check-${branch.replace(/\//g, '-')}-${stamp}.log`);
  try {
    d.write(logPath, ordered.map((r) => `===== ${r.name} =====\n${r.log}\n`).join('\n'));
  } catch (e) {
    d.err(`로그 쓰기 실패: ${e.message}\n`);
  }
  d.out(`${summarize(ordered, logPath)}\n`);
  return exitCode(ordered);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

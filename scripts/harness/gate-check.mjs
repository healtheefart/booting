#!/usr/bin/env node
// 계획의 `[HUMAN-GATE: ...]` 표시를 뽑고, `## HUMAN-GATE 상태` 표와 이슈를 검사하는 게이트(Node 내장만).
// 사용: node scripts/harness/gate-check.mjs [--root <경로>] [--base <ref>] [--final] [--issues] [--list [--stage M<N>]]
// base(기본 origin/main)와의 merge-base 이후 바뀐 단계 계획에서 게이트 ID가 사라지면 문제다(브랜치 종류 무관).
// 종료: 0 통과·건너뜀, 1 문제(조회 실패 포함, 닫힌 쪽), 2 인자 오류.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ghJson, run } from './lib/exec.mjs';
import { plain, section, stripFences, table } from './lib/md.mjs';
import { planForBranch } from './security-gate.mjs';

export const GATE_COLUMNS = ['ID', '단계', '상태', 'blocks', '산출물', '이슈'];
/**
 * 출시 전으로 미룬 게이트 이슈의 라벨(#80, ADR-0023). plan-status는 이 이슈가 Task 시작과 의존을 막지 않게 하고,
 * blocks 라벨은 표가 아니라 출시 전 묶음(스토어 제출 앞)이 정하므로 표와 비교·동기화하지 않는다.
 */
export const RELEASE_LABEL = '출시 전';
/** 출시 전 게이트 이슈가 반드시 막는 대상(스토어 제출). 이 라벨이 빠지면 미룬 확인 없이 제출이 시작된다. */
export const RELEASE_BLOCK = 'blocks:M5-T12';
const KINDS = new Set(['device', 'account', 'money', 'legal', 'mac']);
const STAGE_HEADER = /^\*\*단계:\*\*[ \t]*M(\d+)[ \t]*\r?$/m;
const TASK_LINE = /^###[ \t]+Task[ \t]+(\d+)[ \t]*:(.*)$/;
const STEP_LINE = /^\s*[-*][ \t]+\[[ xX]\][ \t]+\*\*Step[ \t]+(\d+)[^*]*\*\*(.*)$/;
const TAG = /\[HUMAN-GATE:([^\]]*)\]/;
const TAG_ALL = /\[HUMAN-GATE:[^\]]*\]/g;
const LOOSE = /HUMAN[\s_-]*GATE/i;
const STATE_HEADING = /^##[ \t]+HUMAN-GATE 상태[ \t]*$/;
const STATE_SECTION = 'HUMAN-GATE 상태';
/** 형식 검사(LOOSE)를 하지 않는 절: 인계 기록·보안 표·게이트 상태 표는 게이트를 말로 언급한다. */
const LOOSE_EXEMPT = new Set([
  '진행',
  '알게 된 것',
  '결정 기록',
  '막힌 것 / 물을 것',
  '다음 단계에 넘기는 것',
  STATE_SECTION,
  '보안 검토',
  '보안 확인',
]);

/** 펜스 밖 Task 머리·Step 줄의 `[HUMAN-GATE: a, b]`. 알 수 없는 종류는 Error(문제 목록 포함). */
export function extractGates(planText, stage) {
  const gates = [];
  const problems = [];
  let task = null;
  let exempt = false;
  stripFences(planText)
    .split('\n')
    .forEach((raw, i) => {
      const l = raw.replace(/\r$/, '');
      const t = TASK_LINE.exec(l);
      const s = t ? null : STEP_LINE.exec(l);
      if (t) task = Number(t[1]);
      const rest = t ? t[2] : s ? s[2] : null;
      const h2 = /^##[ \t]+(.*?)[ \t]*$/.exec(l);
      if (h2) exempt = LOOSE_EXEMPT.has(h2[1]);
      if (!exempt && LOOSE.test(l) && !STATE_HEADING.test(l)) {
        if (LOOSE.test(l.replace(TAG_ALL, ''))) {
          problems.push(`${i + 1}줄: HUMAN-GATE 표시 형식이 틀렸습니다(\`[HUMAN-GATE: 종류]\`)`);
          return;
        }
        if (rest === null || !TAG.test(rest)) {
          problems.push(
            `${i + 1}줄: HUMAN-GATE 표시는 Task 머리(\`### Task k:\`)나 Step 줄(\`- [ ] **Step s:**\`)에만 씁니다`,
          );
          return;
        }
      }
      const tag = rest === null ? null : TAG.exec(rest);
      if (!tag) return;
      const step = s ? Number(s[1]) : null;
      if (task === null) {
        problems.push(`${i + 1}줄: Task 머리 앞의 HUMAN-GATE는 ID를 정할 수 없습니다`);
        return;
      }
      const id = `M${stage}-T${task}${step === null ? '' : `-S${step}`}`;
      const kinds = tag[1].split(',').map((k) => k.trim());
      const bad = kinds.filter((k) => !KINDS.has(k));
      if (bad.length) {
        problems.push(
          `${i + 1}줄 ${id}: 알 수 없는 HUMAN-GATE 종류 \`${bad.join(', ') || '(빈 값)'}\` (device|account|money|legal|mac)`,
        );
        return;
      }
      gates.push({ id, task, step, kinds, line: i + 1 });
    });
  if (problems.length) throw new Error(problems.join('\n'));
  return gates;
}

const cell = (row, name) => plain(row[GATE_COLUMNS.indexOf(name)] ?? '');

/** `## HUMAN-GATE 상태` 표 문제 목록. */
export function checkGateTable(gates, tableRows, { final = false } = {}) {
  const problems = [];
  const byId = new Map(tableRows.map((r) => [cell(r, 'ID'), r]));
  for (const g of gates) {
    const row = byId.get(g.id);
    if (!row) {
      problems.push(`${g.id}: \`## ${STATE_SECTION}\` 표에 없습니다`);
      continue;
    }
    const state = cell(row, '상태');
    if (state !== '완료' && state !== '남음') {
      problems.push(`${g.id}: 상태는 완료 또는 남음이어야 합니다(현재 \`${state}\`)`);
    } else if (final && state === '남음' && !/^#\d+$/.test(cell(row, '이슈'))) {
      problems.push(`${g.id}: 남음 행에 이슈 번호(#N)가 필요합니다`);
    }
  }
  return problems;
}

const labelName = (l) => (typeof l === 'string' ? l : (l?.name ?? ''));

/** 남음 행의 이슈가 열려 있고 harness-id·blocks 라벨이 표와 같은지 본다. */
export function checkGateIssues(rows, issues) {
  const problems = [];
  for (const row of rows) {
    const id = cell(row, 'ID');
    if (cell(row, '상태') !== '남음') continue;
    const num = /^#(\d+)$/.exec(cell(row, '이슈'));
    if (!num) {
      problems.push(`${id}: 남음 행에 이슈 번호(#N)가 없습니다`);
      continue;
    }
    const issue = issues.find((x) => x.number === Number(num[1]));
    if (!issue) {
      problems.push(`${id}: 이슈 #${num[1]}을 찾지 못했습니다`);
      continue;
    }
    if (String(issue.state).toUpperCase() !== 'OPEN') {
      problems.push(`${id}: 이슈 #${num[1]}이 열려 있지 않습니다(${issue.state})`);
    }
    const first = (issue.body ?? '').split(/\r?\n/)[0] ?? '';
    const hid = /^<!--\s*harness-id:\s*(.+?)\s*-->\s*$/.exec(first)?.[1];
    if (hid !== id) problems.push(`${id}: 이슈 #${num[1]} 본문 harness-id가 다릅니다(${hid ?? '없음'})`);
    const names = (issue.labels ?? []).map(labelName);
    if (names.includes(RELEASE_LABEL)) {
      if (!names.includes(RELEASE_BLOCK)) {
        problems.push(
          `${id}: 이슈 #${num[1]}은 ${RELEASE_LABEL}인데 ${RELEASE_BLOCK} 라벨이 없습니다(스토어 제출을 막지 못함)`,
        );
      }
      continue;
    }
    const have = names.filter((l) => l.startsWith('blocks:')).sort();
    const want = cell(row, 'blocks')
      .split(/[,\s]+/)
      .filter(Boolean)
      .map((b) => `blocks:${b}`)
      .sort();
    if (have.join(',') !== want.join(',')) {
      problems.push(
        `${id}: 이슈 #${num[1]} blocks 라벨이 표와 다릅니다(이슈 ${have.join(',') || '없음'}, 표 ${want.join(',') || '없음'})`,
      );
    }
  }
  return problems;
}

/**
 * merge-base(base, HEAD) 이후 바뀐(커밋·작업 트리 모두) 단계 계획마다, merge-base 시점 계획에 있던 게이트 ID가
 * 지금 파일에 없으면 문제. 그 시점에 파일이 없거나 `**단계:**` 머리가 없으면 비교하지 않는다.
 * 파일을 지우거나 옮기면 그 계획의 게이트가 모두 사라진 것으로 본다. git 실패는 Error(닫힌 쪽).
 */
function goneGates(runner, root, base) {
  const firstLine = (r) => (r.stderr || '').trim().split(/\r?\n/)[0];
  const mb = runner('git', ['merge-base', base, 'HEAD']);
  const sha = (mb.stdout || '').trim();
  if (mb.status !== 0 || !sha) throw new Error(`git merge-base ${base} HEAD 실패: ${firstLine(mb)}`);
  const diff = runner('git', [
    '-c',
    'core.quotepath=false',
    'diff',
    '--name-only',
    '--no-renames',
    sha,
    '--',
    'docs/superpowers/plans',
  ]);
  if (diff.status !== 0) throw new Error(`git diff --name-only 실패: ${firstLine(diff)}`);
  const problems = [];
  const changed = diff.stdout.split(/\r?\n/).filter((f) => /^docs\/superpowers\/plans\/[^/]+\.md$/.test(f));
  for (const rel of changed) {
    const ls = runner('git', ['ls-tree', '--name-only', sha, '--', rel]);
    if (ls.status !== 0) throw new Error(`git ls-tree 실패: ${firstLine(ls)}`);
    if (!ls.stdout.trim()) continue;
    const show = runner('git', ['show', `${sha}:${rel}`]);
    if (show.status !== 0) throw new Error(`git show 실패: ${firstLine(show)}`);
    const head = STAGE_HEADER.exec(show.stdout);
    if (!head) continue;
    const stage = Number(head[1]);
    const abs = join(root, rel);
    const now = new Set(existsSync(abs) ? extractGates(readFileSync(abs, 'utf8'), stage).map((g) => g.id) : []);
    for (const g of extractGates(show.stdout, stage)) {
      if (!now.has(g.id)) {
        problems.push(`${g.id}: ${base} 기준 계획(${rel})에 있던 HUMAN-GATE 표시가 사라졌습니다(지우지 않습니다)`);
      }
    }
  }
  return problems;
}

function parseArgs(argv) {
  const o = { root: process.cwd(), base: 'origin/main', final: false, issues: false, list: false, stage: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--final') o.final = true;
    else if (a === '--issues') o.issues = true;
    else if (a === '--list') o.list = true;
    else if (a === '--root' || a === '--base' || a === '--stage') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${a} 값이 필요합니다`);
      o[a.slice(2)] = v;
    } else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (o.stage !== null && !/^M\d+$/.test(o.stage)) throw new Error(`--stage는 M<N> 형식이어야 합니다: ${o.stage}`);
  if (o.stage !== null && !o.list) throw new Error('--stage는 --list와 함께 씁니다');
  o.root = resolve(o.root);
  return o;
}

const defaultDeps = {
  runner: run,
  out: (s) => process.stdout.write(s),
  err: (s) => process.stderr.write(s),
};

function listGates(plansDir, stage, out, err) {
  const files = existsSync(plansDir)
    ? readdirSync(plansDir)
        .filter((f) => f.endsWith('.md'))
        .sort()
    : [];
  const lines = [];
  const problems = [];
  for (const f of files) {
    const text = readFileSync(join(plansDir, f), 'utf8');
    const head = STAGE_HEADER.exec(text);
    if (!head || (stage && `M${head[1]}` !== stage)) continue;
    try {
      for (const g of extractGates(text, Number(head[1]))) lines.push(`${g.id}\t${g.line}`);
    } catch (e) {
      problems.push(...e.message.split('\n').map((m) => `${f} ${m}`));
    }
  }
  if (problems.length) {
    for (const p of problems) err(`gate-check: ${p}\n`);
    return 1;
  }
  if (lines.length) out(`${lines.join('\n')}\n`);
  return 0;
}

export function main(argv = process.argv.slice(2), deps = {}) {
  const { runner, out, err } = { ...defaultDeps, ...deps };
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    err(`${e.message}\n`);
    return 2;
  }
  const plansDir = join(opts.root, 'docs', 'superpowers', 'plans');
  if (opts.list) return listGates(plansDir, opts.stage, out, err);
  const fail = (problems) => {
    for (const p of problems) err(`gate-check: ${p}\n`);
    return 1;
  };
  try {
    const rootRunner = (c, a) => runner(c, a, { cwd: opts.root });
    const b = rootRunner('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
    const branch = (b.stdout || '').trim();
    if (b.status !== 0 || !branch) throw new Error('git 현재 브랜치 조회 실패');
    // 사라진 게이트 비교는 브랜치 종류와 무관하게 바뀐 단계 계획마다 한다(표 검사 등은 작업 브랜치만).
    const gone = goneGates(rootRunner, opts.root, opts.base);
    if (gone.length) return fail(gone);
    if (!/^m\d+\//.test(branch)) {
      out(`건너뜀 gate-check (작업 브랜치 아님: ${branch})\n`);
      return 0;
    }
    const planPath = planForBranch(branch, plansDir);
    if (!planPath) return fail([`브랜치 ${branch}의 \`**단계:** M<N>\` 계획 파일을 찾지 못했습니다`]);
    const planText = readFileSync(planPath, 'utf8');
    const stage = Number(/^m(\d+)\//.exec(branch)[1]);
    const gates = extractGates(planText, stage);
    if (!gates.length) {
      out('통과 gate-check (HUMAN-GATE 없음)\n');
      return 0;
    }
    const sec = section(planText, STATE_SECTION);
    if (sec === null) {
      if (!opts.final) {
        out('통과 gate-check (작업 중: HUMAN-GATE 상태 표 아직 없음)\n');
        return 0;
      }
      return fail([`계획에 \`## ${STATE_SECTION}\` 절이 없습니다`]);
    }
    const t = table(sec);
    const header = t.header.map(plain);
    if (GATE_COLUMNS.some((c, i) => header[i] !== c)) {
      return fail([`\`## ${STATE_SECTION}\` 표의 열은 ${GATE_COLUMNS.join(' | ')} 순서여야 합니다`]);
    }
    const problems = checkGateTable(gates, t.rows, { final: opts.final });
    if (!problems.length && opts.issues) {
      const issues = ghJson(
        ['issue', 'list', '--state', 'all', '--limit', '500', '--json', 'number,state,labels,body'],
        rootRunner,
      );
      problems.push(...checkGateIssues(t.rows, Array.isArray(issues) ? issues : []));
    }
    if (problems.length) return fail(problems);
    out('통과 gate-check\n');
    return 0;
  } catch (e) {
    err(`gate-check 실패: ${e.message}\n`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

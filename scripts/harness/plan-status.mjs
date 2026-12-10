#!/usr/bin/env node
// 계획 문서·열린 PR·열린 이슈·Orca 작업으로 단계·Task 상태와 "시작 가능" 목록을 계산한다(Node 내장만).
// 사용: node scripts/harness/plan-status.mjs [--json] [--fixture <json파일>] [--run <Run id>] [--root <경로>]
//       node scripts/harness/plan-status.mjs --show M<N>-T<k>   (그 Task 절과 관련 인계 줄만 출력)
// 종료: 0 정상, 1 조회·파싱 실패(시작 가능 목록 비움, 닫힌 쪽), 2 인자 오류.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ghJson, run } from './lib/exec.mjs';
import { checkboxes, section, stripFences } from './lib/md.mjs';
import { extractGates, RELEASE_LABEL } from './gate-check.mjs';
import { harnessId, listIssues } from './issues.mjs';

const STAGE_HEADER = /^\*\*단계:\*\*[ \t]*M(\d+)[ \t]*$/;
const TASK_LINE = /^###[ \t]+Task[ \t]+(\d+)[ \t]*:(.*)$/;
const HEADING = /^#{1,3}[ \t]/;
const DEPENDS = /^\*\*Depends on:\*\*(.*)$/;
const GATE_TAG = /\[HUMAN-GATE:[^\]]*\]/g;
const TASK_ID = /\bM\d+-T\d+\b/g;
const FILES_HEAD = /^\*\*Files:\*\*\s*$/;
const FILES_LINE = /^-\s+(?:Create|Modify|Test|Delete)\s*:/;
/** 계획 맨 아래 인계 네 절(진행·알게 된 것·결정 기록·막힌 것). `--show`가 이 절에서만 관련 줄을 고른다. */
const HANDOFF_SECTIONS = ['진행', '알게 된 것', '결정 기록', '막힌 것'];
const DEFAULT_MAX_WORKERS = 3;
/** 이 종류만 있는 Step 게이트는 같은 Task의 코드 Step을 먼저 진행하게 둔다(의존은 닫힐 때까지 막음). */
const SOFT_KINDS = new Set(['account']);
/** 출시 전으로 미룰 수 있는 종류(허용 목록). device나 mac이 하나 이상 있어야 하고, legal·money가 섞이면 미루지 않는다. */
const LATER_KINDS = new Set(['device', 'mac', 'account']);
const LATER_NEEDS = new Set(['device', 'mac']);
// Orca 작업 상태 중 끝난 것(task-list --status: pending|ready|dispatched|completed|failed|blocked).
const FINISHED_TASK = new Set(['completed', 'failed', 'succeeded', 'cancelled', 'canceled']);

/** `M1`, `M1-T1~T13`, `M2-T1, M2-T3`(쉼표·가운뎃점 구분). `없음`은 빈 목록. 알 수 없는 표기는 Error. */
export function expandDeps(tokens) {
  const out = [];
  for (const raw of String(tokens ?? '').split(/[,·]/)) {
    const tok = raw.replace(/[`*]/g, '').trim();
    if (!tok || tok === '없음' || tok === '-') continue;
    let m;
    if ((m = /^M(\d+)$/.exec(tok))) out.push(`M${m[1]}`);
    else if ((m = /^M(\d+)-T(\d+)$/.exec(tok))) out.push(`M${m[1]}-T${m[2]}`);
    else if (
      (m = /^M(\d+)-T(\d+)\s*~\s*(?:M(\d+)-)?T?(\d+)$/.exec(tok)) &&
      (!m[3] || m[3] === m[1]) &&
      +m[2] <= +m[4]
    ) {
      for (let k = +m[2]; k <= +m[4]; k++) out.push(`M${m[1]}-T${k}`);
    } else throw new Error(`Depends on 표기를 읽을 수 없습니다: ${tok}`);
  }
  return out;
}

/** `a/{x,y}.ts` 한 겹 중괄호를 펼친다. */
function expandBraces(tok) {
  const m = /^(.*?)\{([^{}]*)\}(.*)$/.exec(tok);
  return m ? m[2].split(',').map((p) => `${m[1]}${p.trim()}${m[3]}`) : [tok];
}

/** `**Files:**` 목록 줄의 백틱 토큰(경로·식별자). 겹침 판정용이라 넓게 잡는다(겹치면 차례로 돈다). */
function fileTokens(line) {
  return [...line.matchAll(/`([^`]+)`/g)].flatMap((m) => expandBraces(m[1].trim())).filter(Boolean);
}

/** `**단계:** M<N>` 계획을 Task 단위로 읽는다. 단계 표시가 없으면 null. 잘못된 표시는 Error. */
export function parsePlan(text, file) {
  const ls = stripFences(text)
    .split('\n')
    .map((l) => l.replace(/\r$/, ''));
  const head = ls.map((l) => STAGE_HEADER.exec(l)).find(Boolean);
  if (!head) return null;
  const stage = Number(head[1]);
  const gates = extractGates(text, stage);
  const boxes = checkboxes(text);
  const depends = [];
  const tasks = [];
  let cur = null;
  const close = (endLine) => {
    if (!cur) return;
    const mine = boxes.filter((b) => b.line > cur.start && b.line < endLine);
    cur.task.done = mine.length > 0 && mine.every((b) => b.checked);
    // 체크 안 된 칸과 그 칸의 Step 게이트 ID(없으면 null).
    cur.task.open = mine
      .filter((b) => !b.checked)
      .map((b) => ({ line: b.line, gate: gates.find((g) => g.step !== null && g.line === b.line)?.id ?? null }));
    tasks.push(cur.task);
    cur = null;
  };
  ls.forEach((l, i) => {
    const t = TASK_LINE.exec(l);
    if (t || HEADING.test(l)) close(i + 1);
    if (t) {
      const k = Number(t[1]);
      cur = {
        start: i + 1,
        task: {
          id: `M${stage}-T${k}`,
          title: t[2].replace(GATE_TAG, '').trim(),
          done: false,
          depends: [],
          gates: gates.filter((g) => g.task === k).map((g) => g.id),
          gateKinds: Object.fromEntries(gates.filter((g) => g.task === k).map((g) => [g.id, g.kinds])),
          open: [],
          files: null,
        },
        inFiles: false,
      };
      return;
    }
    if (cur && FILES_HEAD.test(l.trim())) {
      cur.task.files ??= [];
      cur.inFiles = true;
      return;
    }
    if (cur?.inFiles) {
      if (FILES_LINE.test(l.trim())) {
        for (const tok of fileTokens(l)) if (!cur.task.files.includes(tok)) cur.task.files.push(tok);
        return;
      }
      cur.inFiles = false;
    }
    const d = DEPENDS.exec(l.trim());
    if (!d) return;
    if (cur) cur.task.depends.push(...expandDeps(d[1]));
    else if (!tasks.length) depends.push(...expandDeps(d[1]));
  });
  close(ls.length + 1);
  return { stage, file, depends, tasks };
}

const NON_CODING_TITLE = /^(결정|버그):/;
const labelName = (l) => (typeof l === 'string' ? l : (l?.name ?? ''));
const isOpen = (issue) => String(issue?.state ?? '').toUpperCase() === 'OPEN';
const SOURCES = [
  ['prs', 'PR'],
  ['issues', '이슈'],
  ['workers', '작업자'],
];

/** 단계·Task 상태와 시작 가능 목록. 입력 중 하나라도 Error면 시작 가능 목록은 비운다. */
export function computeStatus({ plans, prs, issues, workers, maxWorkers = DEFAULT_MAX_WORKERS }) {
  const errors = [];
  const src = { prs, issues, workers };
  for (const [key, name] of SOURCES) {
    if (src[key] instanceof Error) {
      errors.push(`${name} 조회 실패: ${src[key].message}`);
      src[key] = [];
    } else if (!Array.isArray(src[key])) {
      errors.push(`${name} 조회 실패: 목록이 아닙니다`);
      src[key] = [];
    }
  }
  const openIssues = src.issues.filter(isOpen);
  const blockLabels = new Set(
    openIssues.flatMap((i) => (i.labels ?? []).map(labelName)).filter((l) => l.startsWith('blocks:')),
  );
  // 열린 human-gate 이슈의 harness-id(게이트 ID). 같은 ID의 게이트가 있는 Task는 gated, 단계 의존 판정에도 쓴다.
  const gateIssues = openIssues.filter((i) => (i.labels ?? []).map(labelName).includes('human-gate'));
  const openGateIds = new Set(gateIssues.map((i) => harnessId(i.body)).filter(Boolean));
  // 출시 전 라벨(RELEASE_LABEL)이 붙은 열린 device·mac 게이트(legal·money가 섞이지 않은 것)는 Task 시작과 의존을 막지 않는다(#80, ADR-0023).
  const laterIds = new Set(
    gateIssues
      .filter((i) => (i.labels ?? []).map(labelName).includes(RELEASE_LABEL))
      .map((i) => harnessId(i.body))
      .filter(Boolean),
  );
  const kindsOf = (t, g) => t.gateKinds?.[g] ?? [];
  const isLater = (t, g) => {
    const kinds = kindsOf(t, g);
    return laterIds.has(g) && kinds.every((k) => LATER_KINDS.has(k)) && kinds.some((k) => LATER_NEEDS.has(k));
  };
  // 코드 완료: 다 끝났거나, Task 머리 게이트가 출시 전이거나, 남은 칸이 모두 출시 전 게이트 Step이다.
  const codeDone = (t) =>
    t.done ||
    (t.gates.includes(t.id) && isLater(t, t.id)) ||
    ((t.open ?? []).length > 0 && t.open.every((b) => b.gate && isLater(t, b.gate)));
  // 게이트 칸이 아니거나 이슈가 열려 있지 않은 칸 = 작업자가 할 일.
  const codeLeft = (t) => (t.open ?? []).some((b) => !b.gate || !openGateIds.has(b.gate));
  // 열린 게이트가 Task를 막는가. 출시 전이면 막지 않고, account만인 Step 게이트는 코드 Step이 남아 있으면 막지 않는다.
  const gateBlocks = (t, g) => {
    if (!openGateIds.has(g) || isLater(t, g)) return false;
    const kinds = kindsOf(t, g);
    const soft = g !== t.id && kinds.length > 0 && kinds.every((k) => SOFT_KINDS.has(k));
    return !(soft && codeLeft(t));
  };

  // Task 브랜치(`m<N>/t<k>-…`)는 그 Task만, 옛 단계 브랜치(`m<N>/<slug>`)는 단계 전체를 막는다(ADR-0030).
  const inPr = new Set();
  const prStages = new Set();
  for (const pr of src.prs) {
    for (const id of (section(pr.body ?? '', '끝낸 Task') ?? '').match(TASK_ID) ?? []) inPr.add(id);
    const branch = pr.branch ?? '';
    const t = /^m(\d+)\/t(\d+)(?:-|$)/.exec(branch);
    const m = /^m(\d+)\//.exec(branch);
    if (t) inPr.add(`M${t[1]}-T${t[2]}`);
    else if (m) prStages.add(`M${m[1]}`);
  }
  // 작업 제목 `M<N>-T<k>: …`은 그 Task만, 옛 제목 `M<N>: …`은 단계 전체가 진행 중이다.
  const runningStages = new Set();
  const runningTasks = new Set();
  for (const w of src.workers) {
    const title = String(w?.title ?? '');
    const legacy = /^(M\d+):/.exec(title);
    if (legacy) runningStages.add(legacy[1]);
    else for (const id of /^([^:]*):/.exec(title)?.[1].match(TASK_ID) ?? []) runningTasks.add(id);
  }

  const sorted = [...plans].sort((a, b) => a.stage - b.stage);
  const byStage = new Map(sorted.map((p) => [`M${p.stage}`, p]));
  const allTasks = new Map(sorted.flatMap((p) => p.tasks.map((t) => [t.id, t])));
  // 사람 일만 남은 단계(남은 Task가 모두 Task 머리 HUMAN-GATE이고 그 이슈가 열려 있음)는 다음 단계를 막지 않는다.
  const stageMet = (stage) => {
    const p = byStage.get(stage);
    return !!p && p.tasks.every((t) => codeDone(t) || (t.gates.includes(t.id) && openGateIds.has(t.id)));
  };
  const depMet = (dep) => {
    if (/^M\d+$/.test(dep)) return stageMet(dep);
    const t = allTasks.get(dep);
    return !!t && codeDone(t);
  };

  const tasks = {};
  for (const p of sorted) {
    const stage = `M${p.stage}`;
    for (const t of p.tasks) {
      let s;
      if (t.done) s = 'done';
      else if (inPr.has(t.id)) s = 'open';
      else if (runningStages.has(stage) || runningTasks.has(t.id)) s = 'running';
      else if (![...p.depends, ...t.depends].every(depMet)) s = 'todo';
      else if (
        blockLabels.has(`blocks:${stage}`) ||
        blockLabels.has(`blocks:${t.id}`) ||
        t.gates.some((g) => gateBlocks(t, g)) ||
        codeDone(t)
      )
        s = 'gated';
      else s = 'ready';
      tasks[t.id] = s;
    }
  }

  // 작업자 하나 = Task 하나(ADR-0030). 진행 중·PR 중인 Task나 이번에 고른 Task와 Files가 겹치면 기다린다.
  // Files가 없는 Task는 무엇과도 겹친다고 본다(그 단계에서 혼자 돈다).
  const overlaps = (a, b) => a.files == null || b.files == null || a.files.some((f) => b.files.includes(f));
  const startable = [];
  if (!errors.length) {
    // 사람 답을 기다리는 결정 세션·버그 세션은 코드를 고치지 않으므로 작업자 자리를 차지하지 않는다(#107).
    // 그 밖의 제목(단계 작업자 `M<N>-T<k>:`, 수정 작업자 `수정:`, 알 수 없는 제목)은 센다.
    const coding = src.workers.filter((w) => !NON_CODING_TITLE.test(String(w?.title ?? '')));
    let slots = maxWorkers - coding.length;
    for (const p of sorted) {
      if (slots <= 0) break;
      const stage = `M${p.stage}`;
      if (prStages.has(stage) || runningStages.has(stage)) continue;
      const busy = p.tasks.filter((t) => tasks[t.id] === 'open' || tasks[t.id] === 'running');
      for (const t of p.tasks) {
        if (slots <= 0) break;
        if (tasks[t.id] !== 'ready' || busy.some((b) => overlaps(t, b))) continue;
        startable.push({ stage, tasks: [t.id] });
        busy.push(t);
        slots--;
      }
    }
  }
  return { tasks, startable, errors };
}

const STATE_NAMES = [
  ['done', '완료'],
  ['open', 'PR'],
  ['running', '진행'],
  ['gated', '막힘'],
  ['todo', '의존 대기'],
  ['ready', '할 수 있음'],
];

/** 사람용 출력: 단계별 한 줄 + `시작 가능:` 줄(+ 조회 실패 줄). */
export function render(plans, status) {
  const lines = [];
  for (const p of [...plans].sort((a, b) => a.stage - b.stage)) {
    const counts = STATE_NAMES.map(([k, name]) => `${name} ${p.tasks.filter((t) => status.tasks[t.id] === k).length}`);
    lines.push(`M${p.stage} (${p.file}): ${counts.join(' · ')}`);
  }
  for (const e of status.errors) lines.push(`(조회 실패: ${e})`);
  const st = status.startable.map((s) => `${s.stage}(${s.tasks.join(', ')})`).join(', ');
  lines.push(`시작 가능: ${st || '없음'}`);
  return `${lines.join('\n')}\n`;
}

/**
 * 작업자가 계획 전체를 읽지 않게, Task 하나에 필요한 부분만 돌려준다(#201).
 * 계획 머리 `Depends on`, 그 Task 절, 인계 네 절 중 그 Task나 그 Task가 의존하는 같은 계획 Task를 언급한 줄.
 * 그 Task가 없으면 null.
 */
export function showTask(text, file, id) {
  const m = /^M(\d+)-T(\d+)$/.exec(id);
  const p = m ? parsePlan(text, file) : null;
  if (!p || p.stage !== Number(m[1])) return null;
  const task = p.tasks.find((t) => t.id === id);
  if (!task) return null;
  const ls = text.split('\n').map((l) => l.replace(/\r$/, ''));
  const start = ls.findIndex((l) => TASK_LINE.exec(l)?.[1] === m[2]);
  if (start < 0) return null;
  let end = ls.findIndex((l, i) => i > start && HEADING.test(l));
  if (end < 0) end = ls.length;
  const body = ls.slice(start, end);
  while (body.length && !body.at(-1).trim()) body.pop();

  const related = [id, ...task.depends.filter((d) => d.startsWith(`M${p.stage}-T`))];
  const patterns = related.map((r) => {
    const k = r.split('-T')[1];
    return new RegExp(`\\b${r}\\b|\\bTask ${k}(?!\\d)`);
  });
  const notes = [];
  let sec = null;
  for (const l of ls) {
    const h = /^##[ \t]+(.*)$/.exec(l);
    if (h) {
      sec = HANDOFF_SECTIONS.find((s) => h[1].trim().startsWith(s)) ?? null;
      if (sec) notes.push(`### ${h[1].trim()}`);
      continue;
    }
    if (sec && patterns.some((re) => re.test(l))) notes.push(l);
  }
  // 관련 줄이 없는 절 머리는 뺀다.
  const kept = notes.filter((l, i) => !l.startsWith('### ') || (notes[i + 1] && !notes[i + 1].startsWith('### ')));

  const out = [`# ${file} — ${id}`, ''];
  const head = ls
    .slice(
      0,
      ls.findIndex((l) => TASK_LINE.test(l)),
    )
    .find((l) => DEPENDS.test(l.trim()));
  if (head) out.push(head.trim(), '');
  out.push(...body, '', '## 인계 기록 중 관련 줄');
  out.push(...(kept.length ? kept : ['(없음)']));
  return `${out.join('\n')}\n`;
}

function parseArgs(argv) {
  const o = { root: process.cwd(), json: false, fixture: null, run: null, show: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--root' || a === '--fixture' || a === '--run' || a === '--show') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${a} 값이 필요합니다`);
      o[a.slice(2)] = v;
    } else throw new Error(`알 수 없는 인자: ${a}`);
  }
  o.root = resolve(o.root);
  if (o.fixture) o.fixture = resolve(o.root, o.fixture);
  return o;
}

/** orca `--json` 출력의 result. 실패·`ok: false`·JSON 오류는 Error. */
function orcaResult(runner, args) {
  const fail = (why) => new Error(`orca 조회 실패: ${args.slice(0, 2).join(' ')}: ${why}`);
  const r = runner('orca', args);
  if (r.status !== 0) throw fail((r.stderr || '').split(/\r?\n/)[0]);
  let j;
  try {
    j = JSON.parse(r.stdout);
  } catch {
    throw fail('JSON 오류');
  }
  if (!j || j.ok !== true) throw fail(j?.error?.message ?? 'ok 아님');
  return j.result;
}

/** 지금 Run에서 끝나지 않은 작업의 제목. Run이 없으면 빈 목록. */
export function activeWorkers(runner, runId = null) {
  const id = runId ?? orcaResult(runner, ['orchestration', 'run-current', '--json'])?.runId ?? null;
  if (!id) return [];
  const tasks = orcaResult(runner, ['orchestration', 'task-list', '--run', id, '--json'])?.tasks;
  if (!Array.isArray(tasks)) throw new Error('orca 조회 실패: task-list: 목록이 아닙니다');
  return tasks.filter((t) => !FINISHED_TASK.has(String(t.status))).map((t) => ({ title: String(t.title ?? '') }));
}

const attempt = (fn) => {
  try {
    return fn();
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
};
/** 픽스처 값. 키가 없으면 Error(닫힌 쪽), `{ error }`는 그 이유의 Error. */
const fromFixture = (f, key) => {
  if (!Object.hasOwn(f, key)) return new Error(`픽스처에 ${key} 키가 없습니다`);
  const v = f[key];
  return v && !Array.isArray(v) && typeof v === 'object' && 'error' in v ? new Error(String(v.error)) : v;
};

function readPlans(root) {
  const dir = join(root, 'docs', 'superpowers', 'plans');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => ({ file: f, text: readFileSync(join(dir, f), 'utf8') }));
}

const defaultDeps = {
  runner: run,
  out: (s) => process.stdout.write(s),
  err: (s) => process.stderr.write(s),
};

export function main(argv = process.argv.slice(2), deps = {}) {
  const { runner, out, err } = { ...defaultDeps, ...deps };
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    err(`${e.message}\n`);
    return 2;
  }
  if (opts.show) {
    try {
      const planTexts = opts.fixture
        ? (JSON.parse(readFileSync(opts.fixture, 'utf8')).plans ?? readPlans(opts.root))
        : readPlans(opts.root);
      for (const { file, text } of planTexts) {
        let shown = null;
        try {
          shown = showTask(text, file, opts.show);
        } catch {
          // 파싱 못 하는 다른 계획은 건너뛴다.
        }
        if (shown) {
          out(shown);
          return 0;
        }
      }
      err(`Task를 찾지 못했습니다: ${opts.show}\n`);
      return 1;
    } catch (e) {
      err(`plan-status 실패: ${e.message}\n`);
      return 1;
    }
  }
  try {
    const rootRunner = (c, a) => runner(c, a, { cwd: opts.root });
    let sources;
    let maxWorkers = DEFAULT_MAX_WORKERS;
    if (opts.fixture) {
      const f = JSON.parse(readFileSync(opts.fixture, 'utf8'));
      if (Number.isInteger(f.maxWorkers)) maxWorkers = f.maxWorkers;
      sources = {
        planTexts: Array.isArray(f.plans) ? f.plans : readPlans(opts.root),
        prs: fromFixture(f, 'prs'),
        issues: fromFixture(f, 'issues'),
        workers: fromFixture(f, 'workers'),
      };
    } else {
      sources = {
        planTexts: readPlans(opts.root),
        prs: attempt(() => {
          const r = ghJson(['pr', 'list', '--state', 'open', '--json', 'number,headRefName,body'], rootRunner);
          if (!Array.isArray(r)) throw new Error('gh 조회 실패: pr list: 목록이 아닙니다');
          return r.map((p) => ({ number: p.number, branch: p.headRefName, body: p.body }));
        }),
        issues: attempt(() => listIssues(rootRunner).filter(isOpen)),
        workers: attempt(() => activeWorkers(rootRunner, opts.run)),
      };
    }
    const plans = [];
    const parseErrors = [];
    for (const { file, text } of sources.planTexts) {
      try {
        const p = parsePlan(text, file);
        if (p) plans.push(p);
      } catch (e) {
        parseErrors.push(`계획 파싱 실패: ${file}: ${e.message.split('\n')[0]}`);
      }
    }
    const status = computeStatus({
      plans,
      prs: sources.prs,
      issues: sources.issues,
      workers: sources.workers,
      maxWorkers,
    });
    if (parseErrors.length) {
      status.errors.push(...parseErrors);
      status.startable = [];
    }
    out(opts.json ? `${JSON.stringify(status, null, 2)}\n` : render(plans, status));
    return status.errors.length ? 1 : 0;
  } catch (e) {
    err(`plan-status 실패: ${e.message}\n`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

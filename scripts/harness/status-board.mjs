#!/usr/bin/env node
// 계획·PR·이슈·Orca 상태를 30줄 안팎 상황판으로 보여 준다(읽기 전용, Node 내장만).
// 사용: node scripts/harness/status-board.mjs [--ids] [--run <Run id>] [--root <경로>]
// 소스마다 따로 조회하고, 실패한 소스는 `(조회 실패: …)`로 남긴다(추측으로 채우지 않음).
// 종료: 0, 인자 오류 2.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ghJson, run } from './lib/exec.mjs';
import { section } from './lib/md.mjs';
import { harnessId, listIssues } from './issues.mjs';
import { computeStatus, parsePlan } from './plan-status.mjs';

const MAX_LINES = 40;
const DEFAULT_LIMIT = 3;
const TASK_ID = /\bM\d+-T\d+\b/g;
const FINISHED_TASK = new Set(['completed', 'failed', 'succeeded', 'cancelled', 'canceled']);
const WAIT_PREFIX = '답 필요: ';
const JUDGE_RE = /^조정자 판정\(통과,\s*([0-9a-f]{40})\b/;
const NO_RUN = '(진행 중인 Run 없음)';

const attempt = (fn) => {
  try {
    return fn();
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
};
const reason = (e) =>
  String(e.message ?? e)
    .split(/\r?\n/)[0]
    .slice(0, 100);
const fail = (what, e) => `(조회 실패: ${what}: ${reason(e)})`;
const labelName = (l) => (typeof l === 'string' ? l : (l?.name ?? ''));
const labelsOf = (x) => (x?.labels ?? []).map(labelName);
const isOpen = (i) => String(i?.state ?? '').toUpperCase() === 'OPEN';
const isErr = (v) => v instanceof Error;

function orcaResult(runner, args) {
  const bad = (why) => new Error(`orca ${args.slice(0, 2).join(' ')}: ${why}`);
  const r = runner('orca', args);
  if (r.status !== 0) throw bad((r.stderr || '').split(/\r?\n/)[0] || `종료 코드 ${r.status}`);
  let j;
  try {
    j = JSON.parse(r.stdout);
  } catch {
    throw bad('JSON 오류');
  }
  if (!j || j.ok !== true) throw bad(j?.error?.message ?? 'ok 아님');
  return j.result;
}

function readPlans(root) {
  const dir = join(root, 'docs', 'superpowers', 'plans');
  if (!existsSync(dir)) return [];
  const plans = [];
  for (const f of readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .sort()) {
    const p = parsePlan(readFileSync(join(dir, f), 'utf8'), f);
    if (p) plans.push(p);
  }
  return plans;
}

/**
 * 소스별로 조회한다. 실패한 소스는 Error 값. Run이 없으면 tasks·workers·inbox는 null.
 * BoardData: { plans, prs, issues, run: {id}|Error, tasks, workers, inbox, terminals }
 */
export function collect(runner = run, opts = {}) {
  const root = resolve(opts.root ?? process.cwd());
  const r = (c, a) => runner(c, a, { cwd: root });
  const data = {
    plans: attempt(() => readPlans(root)),
    prs: attempt(() => {
      const list = ghJson(
        ['pr', 'list', '--state', 'open', '--json', 'number,title,headRefName,headRefOid,body,comments,labels'],
        r,
      );
      if (!Array.isArray(list)) throw new Error('gh 조회 실패: pr list: 목록이 아닙니다');
      return list;
    }),
    issues: attempt(() => listIssues(r)),
    terminals: attempt(() => {
      const t = orcaResult(r, ['terminal', 'list', '--json'])?.terminals;
      if (!Array.isArray(t)) throw new Error('orca terminal list: 목록이 아닙니다');
      return t;
    }),
  };
  const runId = attempt(() => opts.run ?? orcaResult(r, ['orchestration', 'run-current', '--json'])?.runId ?? null);
  if (isErr(runId)) {
    data.run = runId;
    data.tasks = data.workers = data.inbox = runId;
    return data;
  }
  data.run = { id: runId };
  if (!runId) {
    data.tasks = data.workers = data.inbox = null;
    return data;
  }
  const list = (key, args) =>
    attempt(() => {
      const v = orcaResult(r, args)?.[key];
      if (!Array.isArray(v)) throw new Error(`orca ${args[1]}: 목록이 아닙니다`);
      return v;
    });
  data.tasks = list('tasks', ['orchestration', 'task-list', '--run', runId, '--json']);
  data.workers = list('workers', ['orchestration', 'worker-list', '--run', runId, '--json']);
  data.inbox = list('messages', ['orchestration', 'inbox', '--terminal', `run:${runId}`, '--json', '--full']);
  return data;
}

/** 목록을 limit건까지 보이고 나머지는 `외 N건`. */
const cut = (items, limit) =>
  items.slice(0, limit).join(' · ') + (items.length > limit ? ` 외 ${items.length - limit}건` : '');

const payloadOf = (m) => {
  if (m && typeof m.payload === 'object' && m.payload) return m.payload;
  try {
    return JSON.parse(m?.payload ?? '{}') ?? {};
  } catch {
    return {};
  }
};
// Orca 우편함 행의 `read`(0/1)가 처리 여부다. `handled` 필드가 있으면 그것도 본다.
const unhandled = (m) => !m.read && !m.handled;
const clip = (s, n = 30) => (s.length > n ? `${s.slice(0, n)}…` : s);
const num = (i) => `#${i.number}`;

function stageState(plan, status, prs) {
  const states = plan.tasks.map((t) => status.tasks[t.id]);
  const done = states.filter((s) => s === 'done').length;
  const ids = new Set(plan.tasks.map((t) => t.id));
  const pr = prs.find((p) => (section(p.body ?? '', '끝낸 Task') ?? '').match(TASK_ID)?.some((id) => ids.has(id)));
  if (states.includes('open')) return pr ? `open(PR #${pr.number})` : 'open';
  if (states.includes('running')) return `running(T${done}/${states.length})`;
  if (states.includes('gated')) return 'gated';
  if (states.includes('ready')) return 'ready';
  if (states.includes('todo')) return 'todo';
  return 'done';
}

/** 마지막 `조정자 판정(` 코멘트의 sha가 head와 다르거나 판정이 없는 열린 PR. */
const unjudged = (prs) =>
  prs.filter((p) => {
    const last = [...(p.comments ?? [])].reverse().find((c) => String(c?.body ?? '').startsWith('조정자 판정('));
    const sha = JUDGE_RE.exec(String(last?.body ?? '').split(/\r?\n/)[0])?.[1];
    return !sha || sha !== p.headRefOid;
  });

/**
 * 결정 보고 중 `답: 나중에`인데 같은 `결정: <ID>`의 decision-deferred 이슈가 없는 것(ID마다 마지막 보고 기준).
 * 게이트의 "나중에"는 게이트 이슈가 대신하므로 같은 harness-id의 human-gate 이슈(열림·닫힘 모두)가 있으면 뺀다(#147).
 */
function deferredWithoutIssue(inbox, issues) {
  const latest = new Map();
  for (const m of inbox) {
    if (m.type !== 'worker_done') continue;
    const id = /^결정:[ \t]*(\S+)/m.exec(m.body ?? '')?.[1];
    if (id) latest.set(id, m);
  }
  const have = new Set(
    issues
      .filter((i) => labelsOf(i).some((l) => l === 'decision-deferred' || l === 'human-gate'))
      .map((i) => harnessId(i.body))
      .filter(Boolean),
  );
  return [...latest].filter(([id, m]) => /^답:[ \t]*나중에/m.test(m.body ?? '') && !have.has(id));
}

function progressLine(data, prsOk, issuesOk, limit) {
  const seg = [];
  if (isErr(data.plans)) seg.push(fail('계획', data.plans));
  else {
    const tasks = isErr(data.tasks) || data.tasks === null ? [] : data.tasks;
    const workers = tasks
      .filter((t) => !FINISHED_TASK.has(String(t.status)))
      .map((t) => ({ title: String(t.title ?? '') }));
    const status = computeStatus({
      plans: data.plans,
      prs: prsOk.map((p) => ({ number: p.number, branch: p.headRefName, body: p.body })),
      issues: issuesOk,
      workers,
    });
    const plans = [...data.plans].sort((a, b) => a.stage - b.stage);
    seg.push(
      plans.length
        ? cut(
            plans.map((p) => `M${p.stage} ${stageState(p, status, prsOk)}`),
            Math.max(limit, 8),
          )
        : '계획 없음',
    );
  }
  for (const [what, v] of [
    ['PR', data.prs],
    ['이슈', data.issues],
  ]) {
    if (isErr(v)) seg.push(fail(what, v));
  }
  return `[진행] ${seg.join(' · ')}`;
}

function workerLine(data, ids, limit) {
  if (isErr(data.tasks)) return `[작업자] ${fail('작업자', data.tasks)}`;
  if (data.tasks === null) return `[작업자] ${NO_RUN}`;
  const dispatch = new Map((isErr(data.workers) ? [] : (data.workers ?? [])).map((w) => [w.taskId, w.dispatchId]));
  const open = data.tasks.filter((t) => !FINISHED_TASK.has(String(t.status)));
  const items = open.map((t) => `${t.title}${ids && dispatch.get(t.id) ? ` (dispatch ${dispatch.get(t.id)})` : ''}`);
  let text = items.length ? cut(items, limit) : '없음';
  if (ids && isErr(data.workers)) text += ` ${fail('dispatch', data.workers)}`;
  return `[작업자] ${text}`;
}

function myLine(data, limit) {
  const seg = [];
  if (isErr(data.terminals)) seg.push(fail('Orca 탭', data.terminals));
  else {
    const waits = data.terminals.map((t) => String(t.title ?? '')).filter((t) => t.startsWith(WAIT_PREFIX));
    seg.push(...waits.slice(0, limit).map((t) => `탭 "${t}"`));
    if (waits.length > limit) seg.push(`외 ${waits.length - limit}건`);
  }
  if (isErr(data.prs)) seg.push(fail('PR', data.prs));
  else {
    const need = data.prs.filter((p) => labelsOf(p).includes('needs-human'));
    if (need.length) seg.push(`PR 확인 ${cut(need.map(num), limit)}`);
  }
  if (isErr(data.issues)) seg.push(fail('이슈', data.issues));
  else {
    const gates = data.issues.filter(isOpen).filter((i) => labelsOf(i).includes('human-gate'));
    const blocking = (i) => labelsOf(i).some((l) => l.startsWith('blocks:'));
    const sorted = [...gates.filter(blocking), ...gates.filter((i) => !blocking(i))];
    if (gates.length) {
      const shown = sorted.slice(0, limit).map((i) => `${num(i)}${blocking(i) ? ' 막음' : ''} ${clip(i.title ?? '')}`);
      const more = gates.length > limit ? ` 외 ${gates.length - limit}건` : '';
      seg.push(`게이트 ${gates.length}건(${shown.join(', ')}${more})`);
    }
  }
  return `[내가 할 일] ${seg.join(' · ') || '없음'}`;
}

function deferredLine(data, limit) {
  if (isErr(data.issues)) return `[미룬 결정] ${fail('이슈', data.issues)}`;
  const d = data.issues.filter(isOpen).filter((i) => labelsOf(i).includes('decision-deferred'));
  return `[미룬 결정] ${
    d.length
      ? `${d.length}건(${cut(
          d.map((i) => `${num(i)} ${clip(i.title ?? '')}`),
          limit,
        )})`
      : '없음'
  }`;
}

function followLine(data, limit) {
  if (isErr(data.issues)) return `[후속·버그] ${fail('이슈', data.issues)}`;
  const all = data.issues.filter(isOpen).filter((i) => labelsOf(i).some((l) => l === 'follow-up' || l === 'bug'));
  if (!all.length) return '[후속·버그] 없음';
  const none = all.filter((i) => labelsOf(i).includes('fix-in:none'));
  const who = none.length ? `(${cut(none.map(num), limit)})` : '';
  return `[후속·버그] fix-in ${all.length - none.length}건, 담당 없음 ${none.length}건${who}`;
}

function coordinatorLine(data, ids, limit) {
  const seg = [];
  if (isErr(data.inbox)) seg.push(fail('메일', data.inbox));
  else if (data.inbox === null) seg.push(NO_RUN);
  else {
    const mails = data.inbox.filter(unhandled);
    const item = (m) => `${ids ? `${m.id} ` : ''}${m.type}: ${clip(m.subject ?? '')}`;
    seg.push(`처리 안 한 메일 ${mails.length}건${mails.length ? `(${cut(mails.map(item), limit)})` : ''}`);
  }
  if (isErr(data.prs)) seg.push(fail('PR', data.prs));
  else {
    const un = unjudged(data.prs);
    seg.push(`판정 안 한 PR ${un.length}건${un.length ? `(${cut(un.map(num), limit)})` : ''}`);
  }
  if (Array.isArray(data.inbox) && !isErr(data.issues)) {
    const miss = deferredWithoutIssue(data.inbox, data.issues);
    if (miss.length) {
      const item = ([id, m]) =>
        `${id}${ids ? ` (message_id ${m.id}, dispatch ${payloadOf(m).dispatchId ?? '?'})` : ''}`;
      seg.push(`이슈 없는 미룬 결정 ${miss.length}건(${cut(miss.map(item), limit)})`);
    }
  }
  return `[조정자가 할 일] ${seg.join(' · ')}`;
}

function build(data, ids, limit) {
  const prsOk = isErr(data.prs) ? [] : data.prs;
  const issuesOk = isErr(data.issues) ? [] : data.issues;
  return [
    progressLine(data, prsOk, issuesOk, limit),
    workerLine(data, ids, limit),
    myLine(data, limit),
    deferredLine(data, limit),
    followLine(data, limit),
    coordinatorLine(data, ids, limit),
  ];
}

/** 상황판 문자열. 40줄을 넘으면 목록을 줄인다. */
export function render(data, opts = {}) {
  const ids = !!opts.ids;
  let lines = build(data, ids, DEFAULT_LIMIT);
  if (lines.join('\n').split('\n').length > MAX_LINES) lines = build(data, ids, 1);
  return `${lines.join('\n').split('\n').slice(0, MAX_LINES).join('\n')}\n`;
}

const defaultDeps = { runner: run, out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) };

export function main(argv = process.argv.slice(2), deps = {}) {
  const { runner, out, err } = { ...defaultDeps, ...deps };
  const o = { ids: false, run: undefined, root: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--ids') o.ids = true;
    else if (a === '--run' || a === '--root') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) {
        err(`${a} 값이 필요합니다\n`);
        return 2;
      }
      o[a.slice(2)] = v;
    } else {
      err(`알 수 없는 인자: ${a}\n`);
      return 2;
    }
  }
  out(render(collect(runner, { run: o.run, root: o.root }), { ids: o.ids }));
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

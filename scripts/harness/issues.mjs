#!/usr/bin/env node
// 게이트·미룬 결정·후속 결함·버그를 GitHub 이슈로 만들고 찾는다(Node 내장만).
// 사용: node scripts/harness/issues.mjs <gate|deferred|followup|bug> --id <id> --title <t> --body-file <p>
//        [--stage M<N>] [--blocks a,b] [--fix-in M<N>|none] [--found-in M<N>] [--root <경로>]
//       node scripts/harness/issues.mjs gate --from-plan <plan파일> [--root <경로>]
// 종료: 0 성공, 1 실패(gh 실패 포함, 닫힌 쪽), 2 인자 오류.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ghJson, run } from './lib/exec.mjs';
import { plain, section, stripFences, table } from './lib/md.mjs';
import { GATE_COLUMNS, RELEASE_LABEL } from './gate-check.mjs';

const EMAIL = /\S+@\S+\.\S+/;
const STATE_SECTION = 'HUMAN-GATE 상태';
const STAGE_RE = /^M\d+$/;
const BLOCK_RE = /^M\d+(-T\d+)?$/;
const FIX_RE = /^(M\d+|none)$/;
const MARKER = /^<!--\s*harness-id:\s*(.+?)\s*-->\s*$/;

const need = (f, key) => {
  if (!f[key]) throw new Error(`${key} 값이 필요합니다`);
  return f[key];
};
const checked = (value, re, name) => {
  if (!re.test(value)) throw new Error(`${name} 형식이 맞지 않습니다: ${value}`);
  return value;
};
const blocksOf = (f) => (f.blocks ?? []).map((b) => `blocks:${checked(b, BLOCK_RE, 'blocks')}`);

export const KINDS = {
  gate: {
    titlePrefix: (f) => `[HG ${f.id}]`,
    labels: (f) => ['human-gate', `stage:${checked(need(f, 'stage'), STAGE_RE, 'stage')}`, ...blocksOf(f)],
  },
  deferred: {
    titlePrefix: (f) => `[결정 미룸 ${f.id}]`,
    labels: (f) => ['decision-deferred', `stage:${checked(need(f, 'stage'), STAGE_RE, 'stage')}`, ...blocksOf(f)],
  },
  followup: {
    titlePrefix: (f) => (f.fixIn === 'none' ? '[후속]' : `[후속 ${f.fixIn}]`),
    labels: (f) => [
      'follow-up',
      `fix-in:${checked(need(f, 'fixIn'), FIX_RE, 'fix-in')}`,
      `found-in:${checked(need(f, 'foundIn'), STAGE_RE, 'found-in')}`,
    ],
  },
  bug: {
    titlePrefix: () => '[버그]',
    labels: (f) => ['bug', `fix-in:${checked(need(f, 'fixIn'), FIX_RE, 'fix-in')}`],
  },
};

const LABEL_STYLE = {
  'human-gate': ['B60205', '사람이 해야 할 남은 일'],
  'decision-deferred': ['FBCA04', '나중으로 미룬 결정'],
  'follow-up': ['0E8A16', '후속 결함'],
  bug: ['D73A4A', '버그'],
  stage: ['5319E7', '발견·등록된 단계'],
  blocks: ['E99695', '열려 있으면 시작되지 않는 대상'],
  [RELEASE_LABEL]: ['BFD4F2', '출시 전으로 미룬 기기·Mac 확인(Task 시작·의존을 막지 않음)'],
  'fix-in': ['1D76DB', '고칠 단계'],
  'found-in': ['C5DEF5', '발견된 단계'],
};
const labelStyle = (name) => LABEL_STYLE[name] ?? LABEL_STYLE[name.split(':')[0]] ?? ['EDEDED', '하네스 라벨'];

/** 종류별 제목·라벨·본문(첫 줄 harness-id)을 만든다. 이메일이 든 제목·본문은 Error. */
export function buildIssue(kind, f) {
  const k = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
  if (!k) throw new Error(`알 수 없는 이슈 종류: ${kind}`);
  const id = need(f, 'id');
  const title = need(f, 'title');
  const body = need(f, 'body');
  if (EMAIL.test(body)) throw new Error('이메일이 든 본문');
  if (EMAIL.test(title)) throw new Error('이메일이 든 제목');
  return {
    title: `${k.titlePrefix(f)} ${title}`,
    labels: k.labels(f),
    body: `<!-- harness-id: ${id} -->\n\n${body}`,
  };
}

/** 본문 첫 줄의 harness-id. 없으면 null. */
export function harnessId(body) {
  return MARKER.exec((body ?? '').split(/\r?\n/)[0] ?? '')?.[1] ?? null;
}

const labelName = (l) => (typeof l === 'string' ? l : (l?.name ?? ''));

/** 이슈 목록(열린 것과 닫힌 것 모두). */
export function listIssues(runner = run, labels = []) {
  const args = ['issue', 'list', '--state', 'all', '--limit', '500', '--json', 'number,title,state,labels,body'];
  for (const l of labels) args.push('--label', l);
  const r = ghJson(args, runner);
  if (!Array.isArray(r)) throw new Error('gh 조회 실패: issue list: 목록이 아닙니다');
  return r;
}

function gh(runner, args) {
  const r = runner('gh', args);
  if (r.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')} 실패: ${(r.stderr || '').split(/\r?\n/)[0]}`);
  return r.stdout ?? '';
}

function createLabels(runner, names) {
  for (const name of names) {
    const [color, description] = labelStyle(name);
    gh(runner, ['label', 'create', name, '--force', '--color', color, '--description', description]);
  }
}

/** 같은 id의 열린 이슈는 재사용(빠진 라벨 추가, gate는 표에 없는 blocks 라벨 제거), 닫힌 것뿐이면 Error, 없으면 만든다. */
export function ensureIssue(kind, f, runner = run) {
  const built = buildIssue(kind, f);
  const same = listIssues(runner).filter((i) => harnessId(i.body) === f.id);
  const open = same.find((i) => String(i.state).toUpperCase() === 'OPEN');
  if (open) {
    const have = new Set((open.labels ?? []).map(labelName));
    // 출시 전으로 미룬 게이트는 blocks 라벨을 출시 전 묶음이 정한다(표와 맞추지 않음, #80).
    const later = kind === 'gate' && have.has(RELEASE_LABEL);
    const missing = built.labels.filter((l) => !have.has(l) && !(later && l.startsWith('blocks:')));
    createLabels(runner, missing);
    for (const l of missing) gh(runner, ['issue', 'edit', String(open.number), '--add-label', l]);
    if (kind === 'gate' && !later) {
      // 게이트는 blocks 라벨을 표와 같게 맞춘다(표에서 뺀 대상은 라벨도 뗀다).
      const stale = [...have].filter((l) => l.startsWith('blocks:') && !built.labels.includes(l));
      for (const l of stale) gh(runner, ['issue', 'edit', String(open.number), '--remove-label', l]);
    }
    return { number: open.number, created: false };
  }
  if (same.length) throw new Error(`같은 ID의 닫힌 이슈 #${same[0].number}`);
  createLabels(runner, built.labels);
  const dir = mkdtempSync(join(tmpdir(), 'harness-issue-'));
  try {
    const file = join(dir, 'body.md');
    writeFileSync(file, built.body, 'utf8');
    const args = ['issue', 'create', '--title', built.title, '--body-file', file];
    for (const l of built.labels) args.push('--label', l);
    const url = gh(runner, args).trim();
    const num = /\/issues\/(\d+)$/.exec(url)?.[1];
    if (!num) throw new Error(`gh issue create 출력에서 이슈 번호를 찾지 못했습니다: ${url.slice(0, 80)}`);
    return { number: Number(num), created: true };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** `## HUMAN-GATE 상태` 표에서 numbers에 든 ID 행의 이슈 칸을 `#N`으로 채운다. 줄바꿈 유지. */
export function fillGateTable(planText, numbers) {
  const sec = section(planText, STATE_SECTION);
  if (sec === null) throw new Error(`계획에 \`## ${STATE_SECTION}\` 절이 없습니다`);
  const header = table(sec).header.map(plain);
  if (GATE_COLUMNS.some((c, i) => header[i] !== c)) {
    throw new Error(`\`## ${STATE_SECTION}\` 표의 열은 ${GATE_COLUMNS.join(' | ')} 순서여야 합니다`);
  }
  const orig = planText.split('\n');
  const clean = stripFences(planText).split('\n');
  const start = clean.findIndex((l) => /^##[ \t]/.test(l) && l.replace(/^##[ \t]+/, '').trim() === STATE_SECTION);
  for (let i = start + 1; i < clean.length && !/^##[ \t]/.test(clean[i]); i++) {
    const cr = orig[i].endsWith('\r') ? '\r' : '';
    const line = orig[i].slice(0, orig[i].length - cr.length);
    if (!line.trim().startsWith('|')) continue;
    const id = plain(
      line
        .trim()
        .replace(/^\|/, '')
        .split(/(?<!\\)\|/)[0],
    );
    if (!numbers.has(id)) continue;
    const body = line.replace(/\s+$/, '').replace(/\|$/, '');
    const cut = body.search(/(?<!\\)\|[^|]*$/);
    if (cut < 0 || !line.trim().endsWith('|')) throw new Error(`${id}: 표 행 끝이 | 로 닫혀야 합니다`);
    orig[i] = `${body.slice(0, cut)}| #${numbers.get(id)} |${cr}`;
  }
  return orig.join('\n');
}

const defaultDeps = {
  runner: run,
  out: (s) => process.stdout.write(s),
  err: (s) => process.stderr.write(s),
};

const VALUE_FLAGS = {
  '--root': 'root',
  '--id': 'id',
  '--title': 'title',
  '--body-file': 'bodyFile',
  '--stage': 'stage',
  '--blocks': 'blocks',
  '--fix-in': 'fixIn',
  '--found-in': 'foundIn',
  '--from-plan': 'fromPlan',
};

function parseArgs(argv) {
  const o = { root: process.cwd(), kind: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (VALUE_FLAGS[a]) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 값이 필요합니다`);
      o[VALUE_FLAGS[a]] = v;
    } else if (a.startsWith('--')) throw new Error(`알 수 없는 인자: ${a}`);
    else if (o.kind === null) o.kind = a;
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (!o.kind || !Object.hasOwn(KINDS, o.kind)) throw new Error('종류는 gate|deferred|followup|bug 중 하나여야 합니다');
  o.root = resolve(o.root);
  if (o.fromPlan !== undefined) {
    if (o.kind !== 'gate') throw new Error('--from-plan은 gate에서만 씁니다');
    o.fromPlan = resolve(o.root, o.fromPlan);
  } else {
    for (const [flag, key] of [
      ['--id', 'id'],
      ['--title', 'title'],
      ['--body-file', 'bodyFile'],
    ]) {
      if (!o[key]) throw new Error(`${flag} 값이 필요합니다`);
    }
    o.bodyFile = resolve(o.root, o.bodyFile);
  }
  return o;
}

const unknown = '미확인';
const gateBody = (id, title) =>
  [
    '## 발견',
    `계획 \`## ${STATE_SECTION}\` 표의 ${id} (${title})`,
    '',
    '## 증상',
    unknown,
    '',
    '## 재현',
    unknown,
    '',
    '## 근거',
    unknown,
    '',
    '## 원인',
    unknown,
    '',
    '## 영향 범위',
    unknown,
    '',
    '## 고칠 방향',
    '사람이 직접 확인하거나 수행한 뒤 이 이슈를 닫는다.',
  ].join('\n');

function fromPlan(opts, runner, out) {
  const text = readFileSync(opts.fromPlan, 'utf8');
  const stage = /^\*\*단계:\*\*[ \t]*(M\d+)[ \t]*\r?$/m.exec(text)?.[1];
  if (!stage) throw new Error('계획에 `**단계:** M<N>`이 없습니다');
  const sec = section(text, STATE_SECTION);
  if (sec === null) throw new Error(`계획에 \`## ${STATE_SECTION}\` 절이 없습니다`);
  const t = table(sec);
  const cellOf = (row, name) => plain(row[GATE_COLUMNS.indexOf(name)] ?? '');
  const numbers = new Map();
  for (const row of t.rows) {
    if (cellOf(row, '상태') !== '남음') continue;
    const id = cellOf(row, 'ID');
    const title = cellOf(row, '산출물') || id;
    const blocks = cellOf(row, 'blocks')
      .split(/[,\s]+/)
      .filter(Boolean);
    const r = ensureIssue('gate', { id, title, stage, blocks, body: gateBody(id, title) }, runner);
    numbers.set(id, r.number);
  }
  if (numbers.size) writeFileSync(opts.fromPlan, fillGateTable(text, numbers), 'utf8');
  for (const [id, n] of numbers) out(`${id}\t#${n}\n`);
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
  try {
    const rootRunner = (c, a) => runner(c, a, { cwd: opts.root });
    if (opts.fromPlan !== undefined) {
      fromPlan(opts, rootRunner, out);
      return 0;
    }
    const f = {
      id: opts.id,
      title: opts.title,
      stage: opts.stage,
      blocks: opts.blocks
        ? opts.blocks
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      fixIn: opts.fixIn,
      foundIn: opts.foundIn,
      body: readFileSync(opts.bodyFile, 'utf8'),
    };
    out(`${ensureIssue(opts.kind, f, rootRunner).number}\n`);
    return 0;
  } catch (e) {
    err(`issues 실패: ${e.message}\n`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

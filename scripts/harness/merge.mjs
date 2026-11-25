#!/usr/bin/env node
// 조건을 모두 확인한 PR만 main에 머지한다(설계 7.3). Node 내장만, 다른 하네스 파일 import 금지.
// 사용: node scripts/harness/merge.mjs <PR번호> [--dry-run] [--human-approved]
// 종료: 0 머지(또는 dry-run 통과), 1 거부·조회 실패(닫힌 쪽), 2 인자 오류.
// 조정자만, 저장소 루트(main 체크아웃)에서만 실행한다.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const SHA_RE = /^[0-9a-f]{40}$/;
const PR_FIELDS =
  'number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments';
const VERDICT_RE = /^조정자 판정\(통과, ([0-9a-f]{40})\b/;
const APPROVAL_RE = /^사람 승인\(([0-9a-f]{40})\)/;
const OK_CONCLUSIONS = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);
const UNKNOWN_RETRIES = 3;
const UNKNOWN_WAIT_MS = 3000;

/** 정규형이 아닌 경로면 사유, 아니면 null. 같은 파일을 다른 철자로 가리키는 우회를 막는다. */
export function pathProblem(p) {
  if (typeof p !== 'string' || p === '') return '빈 경로';
  if (/[\x00-\x1f\x7f]/.test(p)) return '제어 문자';
  if (p.includes('\\')) return '백슬래시';
  if (p.includes(':')) return '콜론';
  if (p.startsWith('/') || p.startsWith('~')) return '절대 경로';
  for (const seg of p.split('/')) {
    if (seg === '') return '빈 조각';
    if (seg === '.' || seg === '..') return '`.`·`..` 조각';
    if (/[. ]$/.test(seg)) return '끝이 점·공백인 조각';
    if (seg.startsWith(' ')) return '앞 공백 조각';
    if (/~\d/.test(seg)) return '8.3 짧은 이름 형태';
  }
  return null;
}

/** 소문자 경로에 적용하는 거부 목록. */
export const DENY = [
  { id: 'harness-scripts', re: /^scripts\/harness(\/|$)/, why: '하네스 스크립트' },
  { id: 'claude-dir', re: /(^|\/)\.claude(\/|$)/, why: '하네스 설정(.claude)' },
  { id: 'github-dir', re: /^\.github(\/|$)/, why: '하네스 설정(.github)' },
  { id: 'claude-md', re: /(^|\/)claude(\.local)?\.md$/, why: '에이전트 지시(CLAUDE.md)' },
  { id: 'agents-md', re: /(^|\/)agents(\.override)?\.md$/, why: '에이전트 지시(AGENTS.md)' },
  { id: 'codex-dir', re: /^\.codex(\/|$)/, why: '하네스 설정(.codex)' },
  { id: 'mcp-json', re: /^\.mcp\.json$/, why: '하네스 설정(.mcp.json)' },
  { id: 'core-beliefs', re: /^docs\/design-docs\/core-beliefs\.md$/, why: '원칙(core-beliefs)' },
  { id: 'prd', re: /^docs\/product\/prd\.md$/, why: '기준(PRD)' },
  { id: 'requirements', re: /^docs\/specs\/[^/]+\/requirements\.md$/, why: '수락 기준(requirements)' },
  { id: 'security', re: /^docs\/security\.md$/, why: '기준(SECURITY)' },
  { id: 'quality', re: /^docs\/quality\.md$/, why: '기준(QUALITY)' },
  { id: 'design-specs', re: /^docs\/superpowers\/specs\//, why: '설계 문서' },
  {
    id: 'quality-config',
    re: /^(jest\.config\.js|jest\.db\.config\.js|eslint\.config\.[^/]+|tsconfig\.json|\.gitattributes|\.lintstagedrc[^/]*|\.prettierrc[^/]*|\.prettierignore|\.eslintignore|babel\.config\.js)$/,
    why: '품질 게이트 설정',
  },
];

/** `--human-approved`로도 머지하지 않는 하네스 항목. */
export const HARNESS_DENY_IDS = new Set([
  'harness-scripts',
  'claude-dir',
  'github-dir',
  'claude-md',
  'agents-md',
  'codex-dir',
  'mcp-json',
]);

/** package.json 안에서 품질 게이트를 정의하는 키. 의존성 버전만 바뀐 변경은 자동 머지 대상이라 파일 전체는 막지 않는다. */
const PACKAGE_GATE_KEYS = ['scripts', 'lint-staged'];

/** merge-base(origin/main, sha)와 sha의 package.json에서 게이트 키가 바뀌었으면 사유. 조회·파싱 실패도 사유(닫힌 쪽). */
export function packageGateProblem(runner, sha) {
  const read = (rev) => {
    const r = runner('git', ['show', `${rev}:package.json`]);
    if (r.status !== 0) throw new Error(`${rev}:package.json 조회 실패: ${String(r.stderr || '').split(/\r?\n/)[0]}`);
    let pkg;
    try {
      pkg = JSON.parse(r.stdout);
    } catch {
      throw new Error(`${rev}:package.json JSON 오류`);
    }
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error(`${rev}:package.json 형식 오류`);
    return pkg;
  };
  try {
    // diff(origin/main...sha)와 같은 기준: 갈라진 지점의 package.json과 비교한다(main이 앞서 가도 오탐하지 않음).
    const mb = runner('git', ['merge-base', 'origin/main', sha]);
    const mbSha = String(mb.stdout ?? '').trim();
    if (mb.status !== 0 || !mbSha) {
      throw new Error(`git merge-base origin/main 실패: ${String(mb.stderr || '').split(/\r?\n/)[0]}`);
    }
    const base = read(mbSha);
    const head = read(sha);
    const changed = PACKAGE_GATE_KEYS.filter((k) => canonical(base[k]) !== canonical(head[k]));
    return changed.length ? `거부 경로(품질 게이트 설정): package.json의 ${changed.join(', ')}` : null;
  } catch (e) {
    return `품질 게이트 설정 확인 실패: ${e.message}`;
  }
}

/** 키 순서와 무관한 JSON 문자열. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  }
  return v === undefined ? 'undefined' : JSON.stringify(v);
}

const RAW_META = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z]\d*)$/;
const SPECIAL_MODES = { 120000: '심볼릭 링크', 160000: 'gitlink(서브모듈)' };

/** `--raw` 줄이면 [status, ...paths]와 옛·새 모드, 아니면 `--name-status` 필드. 형식 오류면 throw. */
function diffFields(line) {
  if (!line.startsWith(':')) return { f: line.split('\t'), modes: [] };
  const tab = line.indexOf('\t');
  const m = tab < 0 ? null : RAW_META.exec(line.slice(0, tab));
  if (!m) throw new Error(`raw 변경 줄 형식 오류: ${JSON.stringify(line)}`);
  return { f: [m[3], ...line.slice(tab + 1).split('\t')], modes: [m[1], m[2]] };
}

/** `git diff --raw -M`(또는 `--name-status -M`) 출력의 모든 경로(이름 변경·복사는 옛 경로와 새 경로 모두). 형식이 어긋나면 throw. */
export function changedPaths(nameStatus) {
  const out = [];
  for (const line of String(nameStatus).split(/\r?\n/)) {
    if (line === '') continue;
    const { f } = diffFields(line);
    const status = f[0];
    if (/^[RC]\d*$/.test(status)) {
      if (f.length !== 3) throw new Error(`이름 변경 줄 형식 오류: ${JSON.stringify(line)}`);
      out.push(f[1], f[2]);
    } else if (/^[AMDTUXB]\d*$/.test(status)) {
      if (f.length !== 2) throw new Error(`변경 줄 형식 오류: ${JSON.stringify(line)}`);
      out.push(f[1]);
    } else {
      throw new Error(`알 수 없는 변경 줄: ${JSON.stringify(line)}`);
    }
  }
  return out;
}

/** `git diff --raw` 출력에서 심볼릭 링크(120000)·gitlink(160000)가 옛·새 어느 쪽에든 있으면 사유. 형식 오류면 throw. */
export function specialModes(rawDiff) {
  const out = [];
  for (const line of String(rawDiff).split(/\r?\n/)) {
    if (line === '') continue;
    const { f, modes } = diffFields(line);
    const kind = modes.map((m) => SPECIAL_MODES[m]).find(Boolean);
    if (kind) out.push(`${kind} 변경: ${f.slice(1).join(' -> ')}`);
  }
  return out;
}

/** 펜스 밖 `## <title>` 절 본문들(같은 제목이 여러 번이면 여러 개). */
function sections(markdown, title) {
  const found = [];
  let cur = null;
  let fence = null;
  for (const line of String(markdown ?? '').split(/\r?\n/)) {
    let m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    // 백틱 펜스의 정보 문자열에는 백틱이 올 수 없다(CommonMark): 그런 줄은 펜스가 아니다.
    if (m && m[1][0] === '`' && m[2].includes('`')) m = null;
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && line.trim() === m[1]) fence = null;
    } else if (m) {
      fence = m[1];
    } else {
      const h = /^ {0,3}(#{1,2})\s+(.*?)\s*#*\s*$/.exec(line);
      if (h) {
        cur = h[1] === '##' && h[2] === title ? [] : null;
        if (cur) found.push(cur);
        continue;
      }
    }
    if (cur) cur.push(line);
  }
  return found.map((lines) => lines.join('\n').trim());
}

/** 첫 줄이 re에 맞는 코멘트 중 마지막(createdAt 순, 없으면 배열 순)의 sha. */
function lastSha(comments, re) {
  if (!Array.isArray(comments)) return null;
  let list = comments.map((c, i) => ({ c, i }));
  if (list.every(({ c }) => !Number.isNaN(Date.parse(c?.createdAt)))) {
    list = list.sort((a, b) => Date.parse(a.c.createdAt) - Date.parse(b.c.createdAt) || a.i - b.i);
  }
  let sha = null;
  for (const { c } of list) {
    const first = String(c?.body ?? '').split(/\r?\n/)[0];
    const m = re.exec(first);
    if (m) sha = m[1];
  }
  return sha;
}

function checkProblem(c) {
  const name = c?.name ?? c?.context ?? '(이름 없음)';
  if (c && typeof c.state === 'string' && c.conclusion === undefined && c.status === undefined) {
    return c.state === 'SUCCESS' ? null : `CI 검사 ${name}: ${c.state}`;
  }
  if (c?.status !== 'COMPLETED') return `CI 검사 ${name}: 끝나지 않음(${c?.status ?? '상태 없음'})`;
  if (!OK_CONCLUSIONS.has(c?.conclusion)) return `CI 검사 ${name}: ${c?.conclusion || '결과 없음'}`;
  return null;
}

/** 설계 7.3의 1~7. pr은 `gh pr view --json <PR_FIELDS>` 결과. */
export function judge(pr, ctx) {
  const reasons = [];
  const humanApproved = ctx?.humanApproved === true;
  const head = pr?.headRefOid;

  // 1. 상태
  if (pr?.state !== 'OPEN') reasons.push(`PR이 OPEN이 아님(${pr?.state})`);
  if (pr?.baseRefName !== 'main') reasons.push(`base가 main이 아님(${pr?.baseRefName})`);
  if (pr?.isDraft !== false) reasons.push('draft PR');
  if (pr?.isCrossRepository !== false) reasons.push('포크에서 온 PR');
  if (typeof head !== 'string' || !SHA_RE.test(head)) reasons.push('head 커밋 SHA를 알 수 없음');

  // 2. CI·머지 상태
  const rollup = pr?.statusCheckRollup;
  if (!Array.isArray(rollup) || rollup.length === 0) reasons.push('CI 검사가 없거나 조회 실패');
  else
    for (const c of rollup) {
      const p = checkProblem(c);
      if (p) reasons.push(p);
    }
  if (pr?.mergeStateStatus !== 'CLEAN') reasons.push(`mergeStateStatus가 CLEAN이 아님(${pr?.mergeStateStatus})`);

  // 3. 조정자 판정
  const verdict = lastSha(pr?.comments, VERDICT_RE);
  if (!verdict) reasons.push('조정자 판정(통과) 코멘트 없음');
  else if (verdict !== head) reasons.push(`조정자 판정 SHA가 head와 다름(${verdict.slice(0, 7)})`);

  if (humanApproved) {
    // 7. 4·5 대신 사람 승인
    const approval = lastSha(pr?.comments, APPROVAL_RE);
    if (!approval) reasons.push('사람 승인 코멘트 없음');
    else if (approval !== head) reasons.push(`사람 승인 SHA가 head와 다름(${approval.slice(0, 7)})`);
  } else {
    // 4. 사람 확인
    const labels = Array.isArray(pr?.labels) ? pr.labels.map((l) => String(l?.name ?? '').toLowerCase()) : null;
    if (!labels) reasons.push('라벨 조회 실패');
    else if (labels.includes('needs-human')) reasons.push('needs-human 라벨');
    const human = sections(pr?.body, '사람 확인 필요');
    if (human.length !== 1) reasons.push(`## 사람 확인 필요 절이 ${human.length}개(1개여야 함)`);
    else if (human[0] !== '없음') reasons.push('## 사람 확인 필요가 "없음"이 아님');
    // 5. 보안 미룸
    const security = sections(pr?.body, '보안');
    if (security.length !== 1) reasons.push(`## 보안 절이 ${security.length}개(1개여야 함)`);
    else if (security[0].includes('미룸')) reasons.push('## 보안 절에 미룸');
  }

  // 6. 변경 경로
  const paths = ctx?.paths;
  if (!Array.isArray(paths) || paths.length === 0) reasons.push('변경 경로 없음');
  else
    for (const p of paths) {
      const prob = pathProblem(p);
      if (prob) {
        reasons.push(`정규형이 아닌 경로(${prob}): ${JSON.stringify(p)}`);
        continue;
      }
      for (const d of DENY) {
        if (!d.re.test(p.toLowerCase())) continue;
        if (humanApproved && !HARNESS_DENY_IDS.has(d.id)) continue;
        reasons.push(`거부 경로(${d.why}${HARNESS_DENY_IDS.has(d.id) ? ', 사람이 직접 머지' : ''}): ${p}`);
      }
    }

  return { ok: reasons.length === 0, reasons };
}

const normPath = (s) => String(s).trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** 저장소 루트의 main 체크아웃이 origin/main과 같고 하네스 변경이 없는지. 문제 목록(비면 통과). */
export function preflight(runner) {
  const problems = [];
  const git = (args, what) => {
    const r = runner('git', args);
    if (r.status !== 0) {
      problems.push(`${what} 조회 실패: ${String(r.stderr || '').split(/\r?\n/)[0]}`);
      return null;
    }
    return String(r.stdout ?? '');
  };

  const top = git(['rev-parse', '--show-toplevel'], '저장소 위치');
  const list = git(['worktree', 'list', '--porcelain'], 'worktree 목록');
  if (top !== null && list !== null) {
    const first = /^worktree (.+?)\s*$/m.exec(list.split(/\r?\n/)[0] ?? '');
    if (!first || !top.trim()) problems.push('저장소 루트를 알 수 없음');
    else if (normPath(top) !== normPath(first[1])) problems.push(`저장소 루트(main 체크아웃)가 아님: ${top.trim()}`);
  }

  // --show-toplevel은 하위 폴더에서도 루트를 주므로 따로 확인한다.
  const prefix = git(['rev-parse', '--show-prefix'], '현재 폴더 위치');
  if (prefix !== null && prefix.trim() !== '')
    problems.push(`저장소 루트가 아닌 하위 폴더에서 실행함(${prefix.trim()})`);

  const branch = git(['branch', '--show-current'], '현재 브랜치');
  if (branch !== null && branch.trim() !== 'main') problems.push(`현재 브랜치가 main이 아님(${branch.trim()})`);

  if (git(['fetch', 'origin'], 'git fetch origin') !== null) {
    const head = git(['rev-parse', 'HEAD'], 'HEAD');
    const origin = git(['rev-parse', 'origin/main'], 'origin/main');
    if (head !== null && origin !== null && (!head.trim() || head.trim() !== origin.trim())) {
      problems.push('로컬 main이 origin/main과 다름');
    }
  }

  const dirty = git(['status', '--porcelain', '--', ':/scripts/harness'], 'scripts/harness 상태');
  if (dirty !== null && dirty.trim()) problems.push('scripts/harness에 커밋 안 된 변경이 있음');

  return problems;
}

function defaultRunner(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { status: 1, stdout: '', stderr: String(r.error.message) };
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function defaultSleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function parseArgs(argv) {
  const o = { number: null, dryRun: false, humanApproved: false };
  for (const a of argv) {
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--human-approved') o.humanApproved = true;
    else if (/^[1-9]\d*$/.test(a) && o.number === null) o.number = a;
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (o.number === null) throw new Error('PR 번호가 필요합니다');
  return o;
}

export function main(argv = process.argv.slice(2), deps = {}) {
  const runner = deps.runner ?? defaultRunner;
  const out = deps.out ?? ((s) => process.stdout.write(s));
  const err = deps.err ?? ((s) => process.stderr.write(s));
  const sleep = deps.sleep ?? defaultSleep;

  let o;
  try {
    o = parseArgs(argv);
  } catch (e) {
    err(`${e.message}\n사용: node scripts/harness/merge.mjs <PR번호> [--dry-run] [--human-approved]\n`);
    return 2;
  }
  const refuse = (reasons) => {
    err(`머지하지 않습니다(PR #${o.number}):\n${reasons.map((r) => `- ${r}`).join('\n')}\n`);
    return 1;
  };

  const pre = preflight(runner);
  if (pre.length) return refuse(pre);

  const view = () => {
    const r = runner('gh', ['pr', 'view', o.number, '--json', PR_FIELDS]);
    if (r.status !== 0) throw new Error(`PR 조회 실패: ${String(r.stderr || '').split(/\r?\n/)[0]}`);
    if (!String(r.stdout ?? '').trim()) throw new Error('PR 조회 실패: 출력 없음');
    let pr;
    try {
      pr = JSON.parse(r.stdout);
    } catch {
      throw new Error('PR 조회 실패: JSON 오류');
    }
    if (String(pr?.number) !== o.number) throw new Error(`PR 조회 실패: 번호가 다름(${pr?.number})`);
    if (typeof pr.headRefOid !== 'string' || !SHA_RE.test(pr.headRefOid))
      throw new Error('PR 조회 실패: head SHA 형식 오류');
    return pr;
  };

  let pr;
  let paths;
  let extra; // judge 밖에서 찾은 거부 사유(링크·gitlink, package.json 게이트 키)
  try {
    pr = view();
    const sha = pr.headRefOid;
    const fetch = runner('git', ['fetch', 'origin', `pull/${o.number}/head`]);
    if (fetch.status !== 0) throw new Error(`PR head 가져오기 실패: ${String(fetch.stderr || '').split(/\r?\n/)[0]}`);
    const diff = runner('git', ['-c', 'core.quotePath=false', 'diff', '--raw', '-M', `origin/main...${sha}`]);
    if (diff.status !== 0) throw new Error(`변경 경로 조회 실패: ${String(diff.stderr || '').split(/\r?\n/)[0]}`);
    if (!String(diff.stdout ?? '').trim()) throw new Error('변경 경로 조회 결과가 비었음');
    // 모드(심볼릭 링크·gitlink)를 확인하려면 모든 줄이 --raw 형식이어야 한다.
    const notRaw = String(diff.stdout)
      .split(/\r?\n/)
      .find((l) => l !== '' && !l.startsWith(':'));
    if (notRaw !== undefined) throw new Error(`--raw 형식이 아닌 변경 줄: ${JSON.stringify(notRaw)}`);
    paths = changedPaths(diff.stdout);
    extra = specialModes(diff.stdout);
    if (!o.humanApproved && paths.includes('package.json')) {
      const p = packageGateProblem(runner, sha);
      if (p) extra.push(p);
    }

    for (let i = 0; i < UNKNOWN_RETRIES && pr.mergeStateStatus === 'UNKNOWN'; i++) {
      sleep(UNKNOWN_WAIT_MS);
      const next = view();
      if (next.headRefOid !== sha) throw new Error('다시 조회하는 동안 head 커밋이 바뀜');
      pr = next;
    }
  } catch (e) {
    return refuse([e.message]);
  }

  const verdict = judge(pr, { paths, humanApproved: o.humanApproved });
  if (!verdict.ok || extra.length) return refuse([...extra, ...verdict.reasons]);

  const sha = pr.headRefOid;
  if (o.dryRun) {
    out(`판정 통과(PR #${o.number}, ${sha}). dry-run이라 머지하지 않습니다.\n`);
    return 0;
  }
  const m = runner('gh', ['pr', 'merge', o.number, '--merge', '--match-head-commit', sha]);
  if (m.status !== 0) {
    err(`머지 실패(PR #${o.number}): ${String(m.stderr || '').split(/\r?\n/)[0]}\n`);
    return 1;
  }
  out(`머지했습니다(PR #${o.number}, ${sha}).\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

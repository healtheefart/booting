#!/usr/bin/env node
// 하네스 보호 훅(PreToolUse). 작업자 세션(cwd가 저장소 루트 체크아웃이 아님)에서
// 하네스 파일 쓰기(Edit·Write·MultiEdit·NotebookEdit, 셸 쓰기), merge.mjs 실행, gh pr merge·gh api,
// 조정자 판정·사람 승인 코멘트 위조를 막는다. 메인 세션(저장소 루트)에서는 아무것도 막지 않는다.
// 목표는 에이전트의 실수와 편법을 막는 것이다. 셸 검사는 문자열 검사라 의도적 우회까지 막지는 못한다(설계 7.3).
// 막으면 stdout에 permissionDecision: deny JSON을 쓰고 종료 0.
import { readFileSync, realpathSync } from 'node:fs';
import { posix } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** 소문자·`/`로 정규화한 저장소 상대 경로에 적용한다. merge.mjs 거부 목록의 하네스 항목과 맞춘다. */
export const PROTECTED = [
  /(^|\/)\.claude(\/|$)/,
  /^scripts\/harness(\/|$)/,
  /^\.github(\/|$)/,
  /(^|\/)claude(\.local)?\.md$/,
  /(^|\/)agents(\.override)?\.md$/,
  /^\.codex(\/|$)/,
  /^\.mcp\.json$/,
];

// 셸 명령 문자열 안의 하네스 경로(소문자·`/` 정규화 후). 앞뒤 경계로 `.claudex` 같은 이름은 빼고, 절대 경로·`./`는 잡는다.
const B = String.raw`(?:^|[\s"'\x60=(/:;&|<>,])`;
const E = String.raw`(?=$|[\s"'\x60;&|)<>/,*?])`;
const SHELL_PROTECTED = new RegExp(
  B +
    String.raw`(?:\.claude|scripts/harness|\.github|\.codex|\.mcp\.json|(?:claude|agents)(?:\.local|\.override)?\.md)` +
    E,
);
const SHELL_WRITE =
  /(>|(?:^|[\s;&|(])(?:sed\b[^;&|\n]*\s-[a-z]*i|tee|mv|cp|rm|set-content|add-content|out-file|new-item|move-item|copy-item|remove-item)(?=[\s;&|)]|$))/;
const MERGE_SCRIPT = new RegExp(B + String.raw`merge\.mjs(?=$|[\s"'\x60;&|)<>])`);
// gh는 명령 위치(처음, ; & | ( 뒤, 공백 뒤)에서 본다. -R/--repo 전역 옵션을 건너뛴다.
const GH = String.raw`(?:^|[\s;&|(\x60])gh(?:\.exe)?`;
const GH_OPTS = String.raw`(?:\s+(?:-r|--repo)\s+\S+|\s+--repo=\S+)*`;
const GH_PR_MERGE = new RegExp(GH + String.raw`\s[^;&|\n]*?\bpr\s+merge\b`);
const GH_API = new RegExp(GH + GH_OPTS + String.raw`\s+api\b`);
const HTTP_MERGE = /\b(?:curl|wget|invoke-restmethod|invoke-webrequest|irm|iwr)\b[^;&|\n]*\/pulls\/[^\s/]+\/merge\b/;
const GH_WRITE_TEXT = new RegExp(GH + GH_OPTS + String.raw`\s+(?:pr|issue)\s+(comment|edit|review)\b([^;&|\n]*)`, 'g');
const VERDICT = /조정자 판정|사람 승인/;
const BODY_FILE = /\s(?:--body-file|-f)/;

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
const TAIL = '하네스 작업은 저장소 루트(main 체크아웃)의 메인 세션에서 합니다.';

/** 경로를 `/`·소문자로 바꾸고 `.`·`..`·끝 `/`를 정리한다. Git Bash 경로(/c/...)는 c:/...로. */
export function normPath(p) {
  let s = String(p ?? '')
    .trim()
    .replace(/\\/g, '/');
  s = s.replace(/^\/([a-z])(\/|$)/i, (_, d) => `${d}:/`);
  s = posix.normalize(s);
  if (s.length > 1 && !/^[a-z]:\/$/i.test(s)) s = s.replace(/\/+$/, '');
  return s.toLowerCase();
}

const isAbs = (s) => /^[a-z]:\//.test(s) || s.startsWith('/');

/**
 * 파일 경로를 저장소 상대 경로(소문자·`/`)로 바꾸는 함수를 만든다. 상대 경로는 cwd 기준이다.
 * 어느 worktree 안에도 없으면 null(저장소 밖 파일은 보호 대상이 아니다).
 */
export function makeRepoRelative(roots, cwd) {
  const rs = roots.map(normPath).sort((a, b) => b.length - a.length);
  const base = normPath(cwd);
  return (p) => {
    let a = normPath(p);
    if (!isAbs(a)) a = normPath(`${base}/${a}`);
    for (const r of rs) {
      if (a === r) return '';
      if (a.startsWith(`${r}/`)) return a.slice(r.length + 1);
    }
    return null;
  };
}

function defaultRunner(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 5000 });
  if (r.error) return { status: 1, stdout: '', stderr: String(r.error.message) };
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** 이 저장소의 worktree 경로들(첫 줄이 저장소 루트). 실패면 null. */
function worktreeRoots(cwd, runner) {
  try {
    const r = runner('git', ['-C', cwd, 'worktree', 'list', '--porcelain']);
    if (r.status !== 0) return null;
    const roots = [...String(r.stdout).matchAll(/^worktree (.+?)\r?$/gm)].map((m) => m[1].trim());
    return roots.length ? roots : null;
  } catch {
    return null;
  }
}

/** cwd가 저장소 루트 체크아웃(첫 worktree)에 속하지 않으면 작업자 세션. 조회 실패면 true(닫힌 쪽). */
export function isWorkerSession(cwd, runner = defaultRunner) {
  try {
    const roots = worktreeRoots(cwd, runner);
    if (!roots) return true;
    const top = runner('git', ['-C', cwd, 'rev-parse', '--show-toplevel']);
    if (top.status !== 0 || !String(top.stdout).trim()) return true;
    return normPath(String(top.stdout).trim()) !== normPath(roots[0]);
  } catch {
    return true;
  }
}

function shellReason(command) {
  const c = String(command ?? '')
    .toLowerCase()
    .replace(/\\/g, '/')
    .replace(/\/(?:\.\/)+/g, '/')
    .replace(/\/{2,}/g, '/');
  if (MERGE_SCRIPT.test(c)) return `작업자 세션에서는 merge.mjs를 실행할 수 없습니다. 머지는 조정자만 합니다. ${TAIL}`;
  if (GH_PR_MERGE.test(c) || HTTP_MERGE.test(c))
    return `작업자 세션에서는 PR을 머지할 수 없습니다(gh pr merge). 머지는 조정자가 merge.mjs로 합니다.`;
  if (GH_API.test(c))
    return `작업자 세션에서는 gh api를 쓸 수 없습니다(머지·판정 우회 방지). gh pr·gh issue 명령을 쓰세요.`;
  for (const m of c.matchAll(GH_WRITE_TEXT)) {
    if (VERDICT.test(c))
      return '작업자 세션에서는 "조정자 판정"·"사람 승인" 문구가 든 PR·이슈 코멘트를 쓸 수 없습니다. 판정은 조정자와 사람이 남깁니다.';
    if (m[1] === 'comment' && BODY_FILE.test(m[2]))
      return '작업자 세션에서는 gh pr/issue comment에 --body-file(-F)을 쓸 수 없습니다(내용을 확인할 수 없음). --body로 쓰세요.';
  }
  const scrubbed = c
    .replace(/\d*>&\d+/g, ' ')
    .replace(/\d*>>?\s*(?:\/dev\/null|\$null|nul)(?![\w/])/g, ' ')
    .replace(/[=-]>/g, ' ');
  if (SHELL_WRITE.test(scrubbed) && SHELL_PROTECTED.test(c))
    return `작업자 세션에서는 셸 명령으로 하네스 파일(.claude, scripts/harness, .github, CLAUDE.md, AGENTS.md)에 쓸 수 없습니다. ${TAIL}`;
  return null;
}

/**
 * 막을 이유(작업자 세션) 또는 null.
 * @param {{tool_name: string, tool_input: object, cwd: string}} input
 * @param {(p: string) => string|null} repoRelative
 * @param {boolean} [worker] 작업자 세션인지. 생략하면 git으로 판정한다.
 */
export function blockReason(input, repoRelative, worker = isWorkerSession(input?.cwd ?? process.cwd())) {
  if (!worker) return null;
  const tool = input?.tool_name;
  const ti = input?.tool_input ?? {};
  if (EDIT_TOOLS.has(tool)) {
    const file = ti.file_path ?? ti.notebook_path;
    if (!file) return null;
    const rel = repoRelative(file);
    if (rel !== null && PROTECTED.some((re) => re.test(rel)))
      return `작업자 세션에서는 하네스 파일을 고칠 수 없습니다: ${rel}. ${TAIL}`;
    return null;
  }
  if (SHELL_TOOLS.has(tool)) return shellReason(ti.command);
  return null;
}

export function main(raw, runner = defaultRunner) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return '';
  }
  let cwd = data.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  try {
    cwd = realpathSync.native(cwd);
  } catch {
    // 없는 폴더면 그대로 둔다(git 조회가 실패해 작업자로 판정된다)
  }
  if (!isWorkerSession(cwd, runner)) return '';
  const roots = worktreeRoots(cwd, runner) ?? [cwd];
  const top = runner('git', ['-C', cwd, 'rev-parse', '--show-toplevel']);
  if (top.status === 0 && String(top.stdout).trim()) roots.push(String(top.stdout).trim());
  const reason = blockReason(data, makeRepoRelative(roots, cwd), true);
  if (!reason) return '';
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `[하네스 보호] ${reason}`,
    },
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let raw = '';
  try {
    raw = readFileSync(0, 'utf8');
  } catch {
    raw = '';
  }
  process.stdout.write(main(raw));
}

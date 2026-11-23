#!/usr/bin/env node
// 계획 연쇄 갱신 훅.
// - check(SessionStart, PostToolUse): 완료된 단계(M n)가 있는데 이후 단계 계획에
//   "앞 계획 반영: M n" 표시가 없으면 plan-cascade 스킬을 쓰라고 알린다.
// - gate(PreToolUse, Edit|Write|MultiEdit): 반영이 남아 있으면 이후 계획의 체크박스 체크,
//   **상태:**·**단계:** 줄 변경, 코드 파일 쓰기를 막는다.
// - gate-shell(PreToolUse, Bash|PowerShell): 같은 상황에서 셸 명령으로 코드 경로에 쓰거나
//   반영 안 된 계획 파일에 [x]를 쓰는 것을 막는다(문자열 검사라 완벽하지 않다. ADR-0012 "빈틈").
// 계획 파일 규칙: docs/superpowers/plans/*.md 안의 `**단계:** Mn`, `**상태:** 진행 전|진행 중|완료`,
// `**앞 계획 반영:** M1(날짜), M2(날짜)`.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';

const projectDir = resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const plansDir = join(projectDir, 'docs', 'superpowers', 'plans');
const CODE_DIRS = ['app', 'src', 'supabase', 'modules', 'scripts'];

function readStdin() {
  try {
    const raw = readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function parsePlan(name, text) {
  const stage = text.match(/\*\*단계:\*\*\s*M(\d+)/);
  if (!stage) return null;
  const status = (text.match(/\*\*상태:\*\*\s*([^\n]+)/)?.[1] ?? '').trim();
  const reflectedLine = text.match(/\*\*앞 계획 반영:\*\*([^\n]*)/)?.[1] ?? '';
  // 형식 `M<n>(YYYY-MM-DD...)`만 반영으로 친다. 설명 문장 속 "M1"은 세지 않는다.
  const reflected = new Set([...reflectedLine.matchAll(/M(\d+)\(\d{4}-\d{2}-\d{2}/g)].map((m) => Number(m[1])));
  const checked = (text.match(/^\s*- \[x\]/gim) ?? []).length;
  const unchecked = (text.match(/^\s*- \[ \]/gm) ?? []).length;
  return { name, stage: Number(stage[1]), status, done: status.startsWith('완료'), reflected, checked, unchecked };
}

function loadPlans(override) {
  if (!existsSync(plansDir)) return [];
  const names = readdirSync(plansDir).filter((f) => f.endsWith('.md'));
  // override가 아직 없는 새 파일이면 그것도 넣어 본다
  if (override && override.name.endsWith('.md') && !names.includes(override.name)) names.push(override.name);
  return names
    .map((f) => {
      const text = override && override.name === f ? override.text : readFileSync(join(plansDir, f), 'utf8');
      return parsePlan(f, text);
    })
    .filter(Boolean);
}

// `**상태:**` 같은 머리 줄 전체(없으면 null)
function headerLine(text, label) {
  return text.match(new RegExp(String.raw`^.*\*\*${label}:\*\*.*$`, 'm'))?.[0] ?? null;
}

// 이전에 `- [ ]`였던 같은 줄이 `- [x]`가 됐는가. 개수가 아니라 줄 단위로 본다(하나 풀고 하나 체크하는 우회 차단).
function newlyChecked(beforeText, afterText) {
  const tally = (text) => {
    const checked = new Map();
    const unchecked = new Map();
    for (const line of text.split(/\r?\n/)) {
      const m = /^(\s*- )\[( |x)\](.*)$/i.exec(line);
      if (!m) continue;
      const key = `${m[1]}[]${m[3].trimEnd()}`;
      const map = m[2] === ' ' ? unchecked : checked;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return { checked, unchecked };
  };
  const b = tally(beforeText);
  const a = tally(afterText);
  for (const [key, n] of a.checked) {
    if (n > (b.checked.get(key) ?? 0) && (b.unchecked.get(key) ?? 0) > 0) return true;
  }
  return false;
}

// 반영이 필요한 (완료된 앞 계획, 이후 계획) 쌍
function pendingCascades(plans) {
  const pending = [];
  for (const done of plans.filter((p) => p.done)) {
    for (const later of plans.filter((p) => p.stage > done.stage && !p.done)) {
      if (!later.reflected.has(done.stage)) pending.push({ from: done, to: later });
    }
  }
  return pending;
}

// Windows에서 Git Bash 경로(/c/Users/...)를 C:/Users/... 로 바꾼다.
function normalizePath(file) {
  if (process.platform === 'win32') {
    const m = /^\/([A-Za-z])(\/|$)/.exec(file);
    if (m) return `${m[1].toUpperCase()}:/${file.slice(m[0].length)}`;
  }
  return file;
}

function isInside(file, dir) {
  const rel = relative(dir, resolve(projectDir, normalizePath(file)));
  return rel !== '' && !rel.startsWith('..') && !rel.includes(':');
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
}

function checkMode(input) {
  const event = input.hook_event_name || 'SessionStart';
  const file = input.tool_input?.file_path;
  if (event === 'PostToolUse' && !(file && isInside(file, plansDir))) return;

  const plans = loadPlans();
  const lines = [];
  const pending = pendingCascades(plans);
  if (pending.length) {
    lines.push(
      '[계획 연쇄 갱신 필요] 완료된 단계의 결과를 이후 계획에 아직 반영하지 않았습니다. plan-cascade 스킬(.claude/skills/plan-cascade/SKILL.md)을 따라 이후 계획을 고친 뒤 진행하세요. 반영 전에는 이후 계획의 체크박스 체크와 코드 파일 쓰기가 훅으로 막힙니다.',
    );
    for (const { from, to } of pending) lines.push(`- M${from.stage}(${from.name}) → M${to.stage}(${to.name})`);
  }
  for (const p of plans) {
    if (!p.done && p.unchecked === 0 && p.checked > 0) {
      lines.push(
        `[계획 상태 확인] ${p.name}의 체크박스가 모두 찼습니다. 완료 판정을 마쳤으면 "**상태:** 완료"로 바꾸세요. 그러면 이후 계획 연쇄 갱신이 시작됩니다.`,
      );
    }
  }
  if (!lines.length) return;
  emit({ hookSpecificOutput: { hookEventName: event, additionalContext: lines.join('\n') } });
}

function newContent(toolName, ti, current) {
  if (toolName === 'Write') return ti.content ?? '';
  const edits = toolName === 'MultiEdit' ? (ti.edits ?? []) : [ti];
  let text = current;
  for (const e of edits) {
    if (typeof e.old_string !== 'string') continue;
    const replacement = e.new_string ?? '';
    // 함수 대체: 대체 문자열의 $&, $$ 같은 특수 패턴을 해석하지 않는다(Edit 도구는 문자 그대로 넣는다).
    text = e.replace_all ? text.split(e.old_string).join(replacement) : text.replace(e.old_string, () => replacement);
  }
  return text;
}

function deny(reason) {
  emit({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  });
}

function gateMode(input) {
  const toolName = input.tool_name;
  const ti = input.tool_input ?? {};
  const file = ti.file_path;
  if (!file || !['Edit', 'Write', 'MultiEdit'].includes(toolName)) return;

  const pending = pendingCascades(loadPlans());
  if (!pending.length) return;
  const list = pending.map(({ from, to }) => `M${from.stage}→M${to.stage}(${to.name})`).join(', ');

  if (isInside(file, plansDir)) {
    const name = relative(plansDir, resolve(projectDir, normalizePath(file)))
      .split(sep)
      .join('/');
    const abs = join(plansDir, name);
    const current = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
    const next = newContent(toolName, ti, current);
    const blockedBefore = pending.some((p) => p.to.name === name);
    // 새 파일이나 통째 바꾸기로 반영 안 된 이후 계획이 새로 생기는 경우도 본다
    const blockedAfter = pendingCascades(loadPlans({ name, text: next })).some((p) => p.to.name === name);
    if (!blockedBefore && !blockedAfter) return;
    const before = parsePlan(name, current);
    const after = parsePlan(name, next);
    const moreChecks = after && after.checked > (before?.checked ?? 0);
    if (moreChecks || newlyChecked(current, next)) {
      deny(
        `이 계획에는 아직 반영하지 않은 앞 단계가 있습니다(${list}). plan-cascade 스킬로 이 계획을 먼저 고치고 "**앞 계획 반영:**"에 단계와 날짜를 적은 뒤 체크하세요.`,
      );
      return;
    }
    if (
      blockedBefore &&
      (headerLine(current, '상태') !== headerLine(next, '상태') ||
        headerLine(current, '단계') !== headerLine(next, '단계'))
    ) {
      deny(
        `이 계획에는 아직 반영하지 않은 앞 단계가 있습니다(${list}). 반영 전에는 "**상태:**"·"**단계:**" 줄을 바꿀 수 없습니다. plan-cascade 스킬로 먼저 반영하세요.`,
      );
    }
    return;
  }

  const inCode = CODE_DIRS.some((d) => isInside(file, join(projectDir, d)));
  if (inCode) {
    deny(
      `앞 단계가 완료됐지만 이후 계획에 아직 반영하지 않았습니다(${list}). 코드를 쓰기 전에 plan-cascade 스킬로 이후 계획을 고치세요.`,
    );
  }
}

// 셸 명령 문자열 검사. 따옴표·변수·별칭(ni, sc, del 등)으로 피할 수 있어 완벽하지 않다(ADR-0012 "빈틈").
const SHELL_WRITE =
  /(>|(?:^|[\s;&|(])(?:sed\b[^;&|\n]*\s-[A-Za-z]*i|tee|mv|cp|rm|Set-Content|Add-Content|Out-File|New-Item|Move-Item|Copy-Item|Remove-Item)(?=[\s;&|)]|$))/i;
const SHELL_CODE_PATH = new RegExp(String.raw`(?:^|[\s"'=(/\\])(?:${CODE_DIRS.join('|')})(?:[/\\]|(?=[\s"';&|)]|$))`);

function gateShellMode(input) {
  if (!['Bash', 'PowerShell'].includes(input.tool_name)) return;
  const command = String(input.tool_input?.command ?? '');
  if (!command) return;
  const pending = pendingCascades(loadPlans());
  if (!pending.length) return;
  const list = pending.map(({ from, to }) => `M${from.stage}→M${to.stage}(${to.name})`).join(', ');

  // 쓰기가 아닌 리디렉션(2>&1, > /dev/null, >$null)과 화살표(=>, ->)는 지우고 본다
  const scrubbed = command
    .replace(/\d*>&\d+/g, ' ')
    .replace(/\d*>>?\s*(?:\/dev\/null|\$null|NUL)(?![\w/\\])/gi, ' ')
    .replace(/[=-]>/g, ' ');

  if (SHELL_WRITE.test(scrubbed) && SHELL_CODE_PATH.test(scrubbed)) {
    deny(
      `앞 단계가 완료됐지만 이후 계획에 아직 반영하지 않았습니다(${list}). 셸 명령으로도 코드 경로(${CODE_DIRS.join(', ')})에 쓸 수 없습니다. plan-cascade 스킬로 이후 계획을 먼저 고치세요.`,
    );
    return;
  }
  if (/\[x\]/i.test(command) && pending.some((p) => command.includes(p.to.name))) {
    deny(
      `반영하지 않은 앞 단계가 있는 계획에 [x]를 쓰려고 합니다(${list}). plan-cascade 스킬로 이 계획을 먼저 고친 뒤 체크하세요.`,
    );
  }
}

const mode = process.argv[2];
const input = readStdin();
if (mode === 'check') checkMode(input);
else if (mode === 'gate') gateMode(input);
else if (mode === 'gate-shell') gateShellMode(input);

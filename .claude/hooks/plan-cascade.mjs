#!/usr/bin/env node
// 계획 연쇄 갱신 훅.
// - check(SessionStart, PostToolUse): 완료된 단계(M n)가 있는데 이후 단계 계획에
//   "앞 계획 반영: M n" 표시가 없으면 plan-cascade 스킬을 쓰라고 알린다.
// 차단(gate·gate-shell) 모드는 없앴다. 병렬 작업에서는 작업자가 시작할 때 plan-cascade in으로 반영한다(설계 8.3).
// 계획 파일 규칙: docs/superpowers/plans/*.md 안의 `**단계:** Mn`, `**상태:** 진행 전|진행 중|완료`,
// `**앞 계획 반영:** M1(날짜), M2(날짜)`.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';

const projectDir = resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const plansDir = join(projectDir, 'docs', 'superpowers', 'plans');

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

function loadPlans() {
  if (!existsSync(plansDir)) return [];
  return readdirSync(plansDir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parsePlan(f, readFileSync(join(plansDir, f), 'utf8')))
    .filter(Boolean);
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
      '[계획 연쇄 갱신 필요] 완료된 단계의 결과를 이후 계획에 아직 반영하지 않았습니다. plan-cascade 스킬(.claude/skills/plan-cascade/SKILL.md)을 따라 이후 계획을 고친 뒤 진행하세요.',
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

const mode = process.argv[2];
const input = readStdin();
if (mode === 'check') checkMode(input);

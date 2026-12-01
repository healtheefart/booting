#!/usr/bin/env node
// PostToolUse·UserPromptSubmit 훅: 세션 문맥(마지막 assistant 응답의 입력 토큰)이 상한(1M 창의 40% = 40만)에
// 가까워지면 35%에서 한 번 미리 알리고, 40%를 넘으면 교대하라고 알린다(#201, ADR-0030).
// 조정자 세션(/main-session)은 제외한다. 같은 단계는 세션마다 한 번만 알린다(40% 뒤로는 2.5만마다 다시).
// 실패는 모두 조용히 종료 0(세션을 막지 않는다).
import { closeSync, openSync, readFileSync, readSync, fstatSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isWorkerSession } from './guard-harness.mjs';

export const BUDGET_TOKENS = 400_000;
export const WARN_TOKENS = 350_000;
export const STEP_TOKENS = 25_000;
const TAIL_BYTES = 256 * 1024;
const COORDINATOR_MARK = '<command-name>/main-session</command-name>';

/** 파일 끝 `bytes`만 읽는다. */
function readTail(path, bytes = TAIL_BYTES) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const len = Math.min(size, bytes);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } finally {
    closeSync(fd);
  }
}

/** 대화 기록 텍스트에서 마지막 assistant 메시지의 문맥 토큰(입력 + 캐시 읽기 + 캐시 만들기). 없으면 null. */
export function lastContextTokens(text) {
  const lines = String(text).split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i].trim();
    if (!l.includes('"usage"')) continue;
    let j;
    try {
      j = JSON.parse(l);
    } catch {
      continue; // 끝부분만 읽어 잘린 첫 줄이나 깨진 줄
    }
    if (j?.type !== 'assistant' || j.isSidechain) continue;
    const u = j.message?.usage;
    if (!u) continue;
    return (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  }
  return null;
}

/** 알림 단계: 0 없음, 1 경고(35%), 2 이상 상한 넘음(40%부터 2.5만마다 1씩). */
export function levelOf(tokens) {
  if (tokens == null || tokens < WARN_TOKENS) return 0;
  if (tokens < BUDGET_TOKENS) return 1;
  return 2 + Math.floor((tokens - BUDGET_TOKENS) / STEP_TOKENS);
}

const man = (n) => `${Math.round(n / 10_000)}만`;

export function message(level, tokens, worker) {
  const head =
    level === 1
      ? `[문맥 ${man(tokens)} 토큰] 세션 문맥 상한(40만, 1M의 40%)에 가까워졌습니다. 지금 하는 Task(또는 일)를 끝내면 교대를 준비하세요. 큰 파일·목록 전체 읽기를 피하세요.`
      : `[문맥 ${man(tokens)} 토큰, 상한 40만 넘음] 새 일을 시작하지 말고 지금 Task·Step 경계에서 교대하세요.`;
  const how = worker
    ? '작업자: 지시서의 `## 세션 교대` 절대로 끝낸 것까지 커밋·인계 기록·PR을 내고, 보고의 `미완료:` 줄에 `교대(문맥 40%): <남은 일>`을 적습니다.'
    : '일반 세션: 사용자에게 문맥이 상한(40%)에 가까워졌거나 넘었다고 알리고, 진행·알게 된 것을 계획 네 절이나 이슈에 남긴 뒤 새 세션(/clear)으로 이어 가자고 제안합니다.';
  return `${head}\n${how}`;
}

/** 사용자가 실제로 /main-session 명령을 입력한 세션인가. 도구 입력·결과에 이 글자가 있는 것은 세지 않는다. */
export function isCoordinatorTranscript(text) {
  for (const l of String(text).split('\n')) {
    if (!l.includes(COORDINATOR_MARK)) continue;
    try {
      const j = JSON.parse(l);
      const c = j?.message?.content;
      if (j?.type === 'user' && typeof c === 'string' && c.includes(COORDINATOR_MARK)) return true;
    } catch {
      // 깨진 줄은 건너뛴다.
    }
  }
  return false;
}

function readState(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

const defaultDeps = {
  readTail,
  readAll: (p) => readFileSync(p, 'utf8'),
  stateDir: tmpdir(),
  isWorker: (cwd) => isWorkerSession(cwd),
  out: (s) => process.stdout.write(s),
};

/** 훅 입력(JSON 문자열)을 받아 필요하면 additionalContext를 출력한다. 항상 0. */
export function main(raw, deps = {}) {
  const d = { ...defaultDeps, ...deps };
  try {
    const input = JSON.parse(raw);
    const path = input?.transcript_path;
    const event = input?.hook_event_name;
    if (!path || (event !== 'PostToolUse' && event !== 'UserPromptSubmit')) return 0;
    const tokens = lastContextTokens(d.readTail(path));
    const level = levelOf(tokens);
    if (!level) return 0;
    const id = String(input.session_id ?? 'unknown').replace(/[^\w.-]/g, '_');
    const stateFile = join(d.stateDir, `booting-context-budget-${id}.json`);
    const state = readState(stateFile);
    if ((state.level ?? 0) >= level) return 0;
    // 조정자 세션은 자기 교대 규칙(main-session의 /clear)을 따른다. 표시는 시작 근처에 있으니 전체를 본다(드물게만 실행).
    const coordinator = isCoordinatorTranscript(d.readAll(path));
    writeFileSync(stateFile, JSON.stringify({ level }), 'utf8');
    if (coordinator) return 0;
    const ctx = message(level, tokens, d.isWorker(input.cwd ?? process.cwd()));
    d.out(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: ctx } }));
  } catch {
    // 알림은 부가 기능이다. 어떤 실패도 세션을 막지 않는다.
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let raw = '';
  try {
    raw = readFileSync(0, 'utf8');
  } catch {
    // 입력 없음
  }
  process.exitCode = main(raw);
}

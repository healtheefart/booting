// 실행: node --test .claude/hooks/context-budget.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUDGET_TOKENS, lastContextTokens, levelOf, main, message, WARN_TOKENS } from './context-budget.mjs';

const assistant = (input, read = 0, create = 0, extra = {}) =>
  JSON.stringify({
    type: 'assistant',
    message: { usage: { input_tokens: input, cache_read_input_tokens: read, cache_creation_input_tokens: create } },
    ...extra,
  });
const user = (text) => JSON.stringify({ type: 'user', message: { content: text } });

/** 가짜 대화 기록으로 훅을 돌린다. 상태 폴더는 테스트마다 새로 만든다. */
function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'ctx-budget-'));
  let transcript = '';
  let outs = [];
  const run = (event = 'PostToolUse', { worker = false, session = 's1' } = {}) => {
    outs = [];
    main(JSON.stringify({ hook_event_name: event, transcript_path: 'x.jsonl', session_id: session, cwd: '.' }), {
      readTail: () => transcript,
      readAll: () => transcript,
      stateDir: dir,
      isWorker: () => worker,
      out: (s) => outs.push(s),
    });
    return outs.map((s) => JSON.parse(s));
  };
  return {
    set: (t) => (transcript = t),
    run,
    done: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('lastContextTokens sums input and cache tokens of the last main assistant message', () => {
  const t = [
    assistant(1, 2, 3),
    '{"type":"assistant","message":{"usage"', // 끝부분만 읽어 잘린 줄
    assistant(10, 100_000, 5),
    assistant(999_999, 0, 0, { isSidechain: true }),
    user('hi'),
  ].join('\n');
  assert.equal(lastContextTokens(t), 100_015);
  assert.equal(lastContextTokens(user('only')), null);
  assert.equal(lastContextTokens('not json\n{"usage"'), null);
});

test('levelOf: quiet below 35%, warn at 35%, over at 40% and every 25k after', () => {
  assert.equal(levelOf(null), 0);
  assert.equal(levelOf(WARN_TOKENS - 1), 0);
  assert.equal(levelOf(WARN_TOKENS), 1);
  assert.equal(levelOf(BUDGET_TOKENS - 1), 1);
  assert.equal(levelOf(BUDGET_TOKENS), 2);
  assert.equal(levelOf(BUDGET_TOKENS + 24_999), 2);
  assert.equal(levelOf(BUDGET_TOKENS + 25_000), 3);
});

test('hook stays quiet below the warning threshold', () => {
  const h = harness();
  try {
    h.set(assistant(10, 150_000));
    assert.deepEqual(h.run(), []);
  } finally {
    h.done();
  }
});

test('hook warns once at 35% and again when crossing 40%, then every 25k', () => {
  const h = harness();
  try {
    h.set(assistant(10, 360_000));
    const [warn] = h.run();
    assert.equal(warn.hookSpecificOutput.hookEventName, 'PostToolUse');
    assert.match(warn.hookSpecificOutput.additionalContext, /교대를 준비/);
    assert.deepEqual(h.run(), [], '같은 단계는 다시 알리지 않음');

    h.set(assistant(10, 410_000));
    const [over] = h.run('UserPromptSubmit');
    assert.equal(over.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    assert.match(over.hookSpecificOutput.additionalContext, /상한 40만 넘음/);
    assert.deepEqual(h.run(), []);

    h.set(assistant(10, 430_000));
    assert.equal(h.run().length, 1, '2.5만 더 늘면 다시 알림');
  } finally {
    h.done();
  }
});

test('hook tells workers to follow the session handoff section and general sessions to tell the user', () => {
  assert.match(message(2, 410_000, true), /## 세션 교대/);
  assert.match(message(2, 410_000, true), /교대\(문맥 40%\)/);
  assert.match(message(2, 410_000, false), /사용자에게/);
  const h = harness();
  try {
    h.set(assistant(10, 410_000));
    const [w] = h.run('PostToolUse', { worker: true });
    assert.match(w.hookSpecificOutput.additionalContext, /## 세션 교대/);
  } finally {
    h.done();
  }
});

test('hook skips the coordinator session (/main-session)', () => {
  const h = harness();
  try {
    h.set([user('<command-name>/main-session</command-name>'), assistant(10, 450_000)].join('\n'));
    assert.deepEqual(h.run(), []);
    // 이 훅을 고치는 일반 세션처럼 도구 입력에만 그 글자가 있으면 조정자가 아니다.
    const toolInput = JSON.stringify({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', input: { content: '<command-name>/main-session</command-name>' } }] },
    });
    h.set([toolInput, assistant(10, 450_000)].join('\n'));
    assert.equal(h.run('PostToolUse', { session: 's2' }).length, 1);
  } finally {
    h.done();
  }
});

test('hook ignores other events, missing transcript and broken input', () => {
  const h = harness();
  try {
    h.set(assistant(10, 450_000));
    assert.deepEqual(h.run('SessionStart'), []);
    let out = '';
    assert.equal(main('not json', { out: (s) => (out += s) }), 0);
    assert.equal(main(JSON.stringify({ hook_event_name: 'PostToolUse' }), { out: (s) => (out += s) }), 0);
    assert.equal(
      main(JSON.stringify({ hook_event_name: 'PostToolUse', transcript_path: 'no/such/file.jsonl' }), {
        out: (s) => (out += s),
      }),
      0,
    );
    assert.equal(out, '');
  } finally {
    h.done();
  }
});

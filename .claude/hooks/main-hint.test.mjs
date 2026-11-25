// 실행: node --test .claude/hooks/main-hint.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HINT, hasActiveRun, main } from './main-hint.mjs';

const ok = (result) => ({ status: 0, stdout: JSON.stringify({ ok: true, result }), stderr: '' });

/** run-list와 run별 worker-list 응답을 주는 가짜 실행기. 호출 기록을 남긴다. */
function fakeOrca(runs, workersByRun = {}) {
  const calls = [];
  const runner = (cmd, args) => {
    calls.push([cmd, ...args]);
    assert.equal(cmd, 'orca');
    if (args[1] === 'run-list') return ok({ runs });
    if (args[1] === 'worker-list') return ok({ workers: workersByRun[args[args.indexOf('--run') + 1]] ?? [] });
    return { status: 1, stdout: '', stderr: 'unknown' };
  };
  return { runner, calls };
}

function capture(runner) {
  let out = '';
  const code = main({ runner, out: (s) => (out += s), isWorker: () => false });
  return { code, out };
}

test('main-hint prints nothing when orca missing', () => {
  const missing = () => ({ status: 1, stdout: '', stderr: 'spawn orca ENOENT' });
  assert.deepEqual(capture(missing), { code: 0, out: '' });
  const throws = () => {
    throw new Error('ENOENT');
  };
  assert.deepEqual(capture(throws), { code: 0, out: '' });
});

test('main-hint prints nothing on bad JSON or ok:false', () => {
  assert.deepEqual(
    capture(() => ({ status: 0, stdout: 'not json', stderr: '' })),
    { code: 0, out: '' },
  );
  assert.deepEqual(
    capture(() => ({ status: 0, stdout: '{"ok":false}', stderr: '' })),
    { code: 0, out: '' },
  );
  assert.deepEqual(
    capture(() => ({ status: 0, stdout: '{"ok":true,"result":{}}', stderr: '' })),
    {
      code: 0,
      out: '',
    },
  );
});

test('main-hint prints one line when an autonomous run has a live worker', () => {
  const { runner, calls } = fakeOrca(
    [
      { id: 'r-old', objective: '부팅 자율 진행 (이전)', legacy: 1 },
      { id: 'r-other', objective: '다른 일', legacy: 0 },
      { id: 'r1', objective: '부팅 자율 진행: M3', legacy: false },
    ],
    {
      r1: [
        { state: 'succeeded', terminalState: 'released' },
        { state: 'running', terminalState: 'live' },
      ],
    },
  );
  const r = capture(runner);
  assert.equal(r.code, 0);
  assert.equal(r.out, `${HINT}\n`);
  assert.equal(HINT, '[부팅] 진행 중인 자율 작업이 있습니다. 이 세션을 메인 세션으로 쓰려면 /main-session 을 입력하세요.');
  // legacy Run과 objective가 다른 Run은 worker-list를 조회하지 않는다
  assert.deepEqual(
    calls.filter((c) => c[2] === 'worker-list').map((c) => c[c.indexOf('--run') + 1]),
    ['r1'],
  );
  assert.ok(calls.every((c) => c.includes('--json')));
});

test('main-hint prints nothing when all workers are released or no matching run', () => {
  const allReleased = fakeOrca([{ id: 'r1', objective: '부팅 자율 진행', legacy: 0 }], {
    r1: [
      { state: 'succeeded', terminalState: 'released' },
      { state: 'failed', terminalState: 'released' },
    ],
  });
  assert.deepEqual(capture(allReleased.runner), { code: 0, out: '' });
  const noWorkers = fakeOrca([{ id: 'r1', objective: '부팅 자율 진행', legacy: 0 }], { r1: [] });
  assert.deepEqual(capture(noWorkers.runner), { code: 0, out: '' });
  const legacyOnly = fakeOrca([{ id: 'r1', objective: '부팅 자율 진행', legacy: true }], {
    r1: [{ state: 'running', terminalState: 'live' }],
  });
  assert.deepEqual(capture(legacyOnly.runner), { code: 0, out: '' });
});

test('main-hint skips a run whose worker-list fails but checks the next one', () => {
  const runner = (cmd, args) => {
    if (args[1] === 'run-list')
      return ok({
        runs: [
          { id: 'bad', objective: '부팅 자율 진행', legacy: 0 },
          { id: 'good', objective: '부팅 자율 진행', legacy: 0 },
        ],
      });
    const id = args[args.indexOf('--run') + 1];
    return id === 'bad'
      ? { status: 1, stdout: '', stderr: 'x' }
      : ok({ workers: [{ state: 'running', terminalState: 'live' }] });
  };
  assert.equal(hasActiveRun(runner), true);
});

test('main-hint stays silent in a worker session', () => {
  const { runner, calls } = fakeOrca([{ id: 'r1', objective: '부팅 자율 진행', legacy: 0 }], {
    r1: [{ state: 'running', terminalState: 'live' }],
  });
  let out = '';
  const code = main({ runner, out: (s) => (out += s), isWorker: () => true });
  assert.deepEqual({ code, out }, { code: 0, out: '' });
  assert.equal(calls.length, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activeWorkers, computeStatus, expandDeps, main, parsePlan } from './plan-status.mjs';

const plan = (stage, body, head = '') => `# M${stage} 계획\r\n\r\n**단계:** M${stage}\r\n${head}\r\n${body}`;

const m1 = plan(
  1,
  [
    '### Task 1: 하나',
    '- [x] **Step 1:** 테스트',
    '- [x] **Step 2:** 구현',
    '',
    '### Task 2: 둘',
    '- [x] **Step 1:** 테스트',
    '- [ ] **Step 2:** 구현',
    '',
    '### Task 3: 사람 일 [HUMAN-GATE: device]',
    '- [ ] **Step 1:** 실기기',
    '',
    '## 진행',
    '- [ ] 아래 절 체크박스는 Task가 아니다',
  ].join('\r\n'),
);

const m2 = plan(
  2,
  [
    '### Task 1: 하나',
    '**Depends on:** M1-T1',
    '- [ ] **Step 1:** 테스트',
    '',
    '### Task 2: 둘',
    '- [ ] **Step 1:** 테스트',
  ].join('\n'),
  '**Depends on:** M1',
);

const m3 = plan(3, ['### Task 1: 하나', '- [ ] **Step 1:** 테스트'].join('\n'));
const m4 = plan(4, ['### Task 1: 하나', '- [ ] **Step 1:** 테스트'].join('\n'));

const base = (over = {}) => ({ plans: [], prs: [], issues: [], workers: [], maxWorkers: 3, ...over });
const openIssue = (id, labels = []) => ({
  number: 7,
  title: 't',
  state: 'OPEN',
  labels: labels.map((name) => ({ name })),
  body: `<!-- harness-id: ${id} -->\n\n본문`,
});

test('parsePlan marks task done only when all steps checked', () => {
  const p = parsePlan(m1, 'm1.md');
  assert.equal(p.stage, 1);
  assert.equal(p.file, 'm1.md');
  assert.deepEqual(
    p.tasks.map((t) => [t.id, t.done]),
    [
      ['M1-T1', true],
      ['M1-T2', false],
      ['M1-T3', false],
    ],
  );
  assert.deepEqual(p.tasks[2].gates, ['M1-T3']);
  assert.equal(p.tasks[0].title, '하나');
  assert.equal(parsePlan('# 단계 없음\n### Task 1: x\n- [x] a', 'x.md'), null);
});

test('parsePlan reads plan and task Depends on', () => {
  const p = parsePlan(m2, 'm2.md');
  assert.deepEqual(p.depends, ['M1']);
  assert.deepEqual(p.tasks[0].depends, ['M1-T1']);
  assert.deepEqual(p.tasks[1].depends, []);
});

test('parsePlan ignores fenced checkboxes', () => {
  const text = plan(
    1,
    ['### Task 1: 하나', '- [x] **Step 1:** 끝', '```', '- [ ] 예시', '### Task 9: 가짜', '```'].join('\n'),
  );
  const p = parsePlan(text, 'a.md');
  assert.deepEqual(
    p.tasks.map((t) => [t.id, t.done]),
    [['M1-T1', true]],
  );
});

test('parsePlan task without checkboxes is not done', () => {
  const p = parsePlan(plan(1, '### Task 1: 빈 Task\n설명만'), 'a.md');
  assert.equal(p.tasks[0].done, false);
});

test('expandDeps handles range and dot separator', () => {
  assert.deepEqual(expandDeps('M1'), ['M1']);
  assert.deepEqual(expandDeps('M1-T1~T3, M2-T1 · M2-T3'), ['M1-T1', 'M1-T2', 'M1-T3', 'M2-T1', 'M2-T3']);
  assert.deepEqual(expandDeps('`M1-T2~M1-T3`·M4'), ['M1-T2', 'M1-T3', 'M4']);
  assert.deepEqual(expandDeps('없음'), []);
  assert.throws(() => expandDeps('M1-T3~T1'), /Depends on/);
  assert.throws(() => expandDeps('Task 3'), /Depends on/);
});

test('dependency not satisfied leaves task todo, satisfied is ready', () => {
  const plans = [parsePlan(m1, 'm1.md'), parsePlan(m2, 'm2.md')];
  const s = computeStatus(base({ plans }));
  assert.equal(s.tasks['M1-T1'], 'done');
  assert.equal(s.tasks['M1-T2'], 'ready');
  assert.equal(s.tasks['M2-T1'], 'todo');
  assert.equal(s.tasks['M2-T2'], 'todo');
  assert.deepEqual(s.startable, [{ stage: 'M1', tasks: ['M1-T2', 'M1-T3'] }]);
  assert.deepEqual(s.errors, []);
});

test('task with open PR is open and stage not startable', () => {
  const plans = [parsePlan(m1, 'm1.md')];
  const prs = [
    { number: 5, branch: 'm1/core', body: '## 요약\r\n끝\r\n\r\n## 끝낸 Task\r\nM1-T2\r\n\r\n## 보안\r\n없음' },
  ];
  const s = computeStatus(base({ plans, prs }));
  assert.equal(s.tasks['M1-T2'], 'open');
  assert.equal(s.tasks['M1-T3'], 'ready');
  assert.deepEqual(s.startable, []);
});

test('open PR on stage branch without task ids still blocks the stage', () => {
  const s = computeStatus(
    base({ plans: [parsePlan(m3, 'm3.md')], prs: [{ number: 6, branch: 'm3/care', body: '## 요약\n' }] }),
  );
  assert.equal(s.tasks['M3-T1'], 'ready');
  assert.deepEqual(s.startable, []);
});

test('worker title marks unfinished tasks of its stage running', () => {
  const plans = [parsePlan(m1, 'm1.md'), parsePlan(m3, 'm3.md')];
  const s = computeStatus(base({ plans, workers: [{ title: 'M1: 핵심 루프' }] }));
  assert.equal(s.tasks['M1-T1'], 'done');
  assert.equal(s.tasks['M1-T2'], 'running');
  assert.equal(s.tasks['M1-T3'], 'running');
  assert.deepEqual(s.startable, [{ stage: 'M3', tasks: ['M3-T1'] }]);
});

test('blocks label gates task', () => {
  const plans = [parsePlan(m3, 'm3.md'), parsePlan(m4, 'm4.md')];
  const issues = [
    openIssue('M1-T9-S1', ['human-gate', 'blocks:M3']),
    openIssue('D-1', ['blocks:M4-T1']),
    { ...openIssue('old', ['blocks:M4']), state: 'CLOSED' },
  ];
  const s = computeStatus(base({ plans, issues }));
  assert.equal(s.tasks['M3-T1'], 'gated');
  assert.equal(s.tasks['M4-T1'], 'gated');
  assert.deepEqual(s.startable, []);
  const labelsAsStrings = computeStatus(base({ plans, issues: [{ ...openIssue('x'), labels: ['blocks:M3-T1'] }] }));
  assert.equal(labelsAsStrings.tasks['M3-T1'], 'gated');
});

test('stage dependency satisfied when only human-gate tasks remain with open issues', () => {
  const doneButGate = plan(
    1,
    [
      '### Task 1: 하나',
      '- [x] **Step 1:** 끝',
      '',
      '### Task 3: 사람 [HUMAN-GATE: device]',
      '- [ ] **Step 1:** 실기기',
    ].join('\n'),
  );
  const plans = [parsePlan(doneButGate, 'm1.md'), parsePlan(m2, 'm2.md')];
  const without = computeStatus(base({ plans }));
  assert.equal(without.tasks['M2-T2'], 'todo');
  const closed = computeStatus(base({ plans, issues: [{ ...openIssue('M1-T3', ['human-gate']), state: 'CLOSED' }] }));
  assert.equal(closed.tasks['M2-T2'], 'todo');
  const s = computeStatus(base({ plans, issues: [openIssue('M1-T3', ['human-gate'])] }));
  assert.equal(s.tasks['M2-T2'], 'ready');
  assert.equal(s.tasks['M2-T1'], 'ready');
  assert.equal(s.tasks['M1-T3'], 'gated');
  assert.deepEqual(s.startable, [{ stage: 'M2', tasks: ['M2-T1', 'M2-T2'] }]);
  const noLabel = computeStatus(base({ plans, issues: [openIssue('M1-T3', ['bug'])] }));
  assert.equal(noLabel.tasks['M1-T3'], 'ready');
  assert.equal(noLabel.tasks['M2-T2'], 'todo');
});

test('step-level human gate does not satisfy stage dependency', () => {
  const stepGate = plan(1, ['### Task 1: 하나', '- [ ] **Step 1:** 실기기 [HUMAN-GATE: device]'].join('\n'));
  const plans = [parsePlan(stepGate, 'm1.md'), parsePlan(m2, 'm2.md')];
  const s = computeStatus(base({ plans, issues: [openIssue('M1-T1-S1', ['human-gate'])] }));
  assert.equal(s.tasks['M2-T2'], 'todo');
});

test('unknown dependency is never satisfied', () => {
  const p = plan(2, '### Task 1: 하나\n- [ ] a', '**Depends on:** M9-T1');
  const s = computeStatus(base({ plans: [parsePlan(p, 'm2.md')] }));
  assert.equal(s.tasks['M2-T1'], 'todo');
});

test('maxWorkers caps startable', () => {
  const plans = [parsePlan(m3, 'm3.md'), parsePlan(m4, 'm4.md'), parsePlan(plan(5, '### Task 1: x\n- [ ] a'), 'm5.md')];
  const s = computeStatus(base({ plans, workers: [{ title: '결정: M2-문구' }], maxWorkers: 2 }));
  assert.deepEqual(
    s.startable.map((x) => x.stage),
    ['M3'],
  );
  const full = computeStatus(base({ plans, workers: [{ title: 'a' }, { title: 'b' }, { title: 'c' }] }));
  assert.deepEqual(full.startable, []);
});

test('computeStatus with failed issues source starts nothing', () => {
  const plans = [parsePlan(m3, 'm3.md')];
  const s = computeStatus(base({ plans, issues: new Error('gh 조회 실패: issue list: boom') }));
  assert.deepEqual(s.startable, []);
  assert.equal(s.errors.length, 1);
  assert.match(s.errors[0], /이슈.*boom/);
  for (const src of ['prs', 'workers']) {
    const r = computeStatus(base({ plans, [src]: new Error('x') }));
    assert.deepEqual(r.startable, []);
    assert.equal(r.errors.length, 1);
  }
});

function withFixture(fixture, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'));
  try {
    const file = join(dir, 'f.json');
    writeFileSync(file, JSON.stringify(fixture), 'utf8');
    return fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('CLI --fixture prints stage lines and startable without external calls', () => {
  const runner = () => {
    throw new Error('외부 명령을 부르면 안 됨');
  };
  const fixture = {
    plans: [
      { file: 'm1.md', text: m1 },
      { file: 'm2.md', text: m2 },
    ],
    prs: [],
    issues: [],
    workers: [],
  };
  let out = '';
  const code = withFixture(fixture, (f) => main(['--fixture', f], { runner, out: (s) => (out += s), err: () => {} }));
  assert.equal(code, 0);
  assert.match(out, /^M1 .*완료 1 .*할 수 있음 2$/m);
  assert.match(out, /^M2 .*의존 대기 2 .*할 수 있음 0$/m);
  assert.match(out, /^시작 가능: M1\(M1-T2, M1-T3\)$/m);

  let json = '';
  const failed = withFixture({ ...fixture, issues: { error: 'boom' } }, (f) =>
    main(['--json', '--fixture', f], { runner, out: (s) => (json += s), err: () => {} }),
  );
  assert.equal(failed, 1);
  const parsed = JSON.parse(json);
  assert.deepEqual(parsed.startable, []);
  assert.match(parsed.errors[0], /boom/);
});

test('CLI rejects unknown arguments with exit 2', () => {
  let err = '';
  assert.equal(main(['--nope'], { out: () => {}, err: (s) => (err += s) }), 2);
  assert.match(err, /알 수 없는 인자/);
});

test('activeWorkers lists unfinished orca tasks of the current run', () => {
  const calls = [];
  const orca =
    (current, tasks, status = 0) =>
    (cmd, args) => {
      calls.push([cmd, ...args]);
      if (status !== 0) return { status, stdout: '', stderr: 'orca 꺼짐' };
      const result = args[1] === 'run-current' ? current : { tasks, runId: 'run_1' };
      return { status: 0, stdout: JSON.stringify({ ok: true, result }), stderr: '' };
    };
  const tasks = [
    { id: 'a', status: 'completed', title: 'M1: 끝남' },
    { id: 'b', status: 'dispatched', title: 'M2: 진행' },
    { id: 'c', status: 'failed', title: 'M3: 실패' },
    { id: 'd', status: 'blocked', title: '결정: M2-x' },
  ];
  assert.deepEqual(activeWorkers(orca({ runId: 'run_1' }, tasks)), [{ title: 'M2: 진행' }, { title: '결정: M2-x' }]);
  assert.deepEqual(calls.at(-1), ['orca', 'orchestration', 'task-list', '--run', 'run_1', '--json']);
  assert.deepEqual(activeWorkers(orca({ runId: null }, tasks)), []);
  calls.length = 0;
  activeWorkers(orca(null, tasks), 'run_9');
  assert.deepEqual(calls, [['orca', 'orchestration', 'task-list', '--run', 'run_9', '--json']]);
  assert.throws(() => activeWorkers(orca(null, [], 1)), /orca 조회 실패/);
  const notOk = () => ({ status: 0, stdout: JSON.stringify({ ok: false, error: { message: 'no run' } }), stderr: '' });
  assert.throws(() => activeWorkers(notOk), /no run/);
});

test('open human-gate issue for a step gate makes its task gated', () => {
  const stepGate = plan(
    1,
    ['### Task 1: 하나', '- [ ] **Step 1:** 실기기 [HUMAN-GATE: device]', '', '### Task 2: 둘', '- [ ] a'].join('\n'),
  );
  const plans = [parsePlan(stepGate, 'm1.md')];
  const s = computeStatus(base({ plans, issues: [openIssue('M1-T1-S1', ['human-gate'])] }));
  assert.equal(s.tasks['M1-T1'], 'gated');
  assert.equal(s.tasks['M1-T2'], 'ready');
  assert.deepEqual(s.startable, [{ stage: 'M1', tasks: ['M1-T2'] }]);
  const closed = computeStatus(
    base({ plans, issues: [{ ...openIssue('M1-T1-S1', ['human-gate']), state: 'CLOSED' }] }),
  );
  assert.equal(closed.tasks['M1-T1'], 'ready');
});

test('CLI --fixture missing a source key starts nothing', () => {
  for (const key of ['prs', 'issues', 'workers']) {
    const fixture = { plans: [{ file: 'm3.md', text: m3 }], prs: [], issues: [], workers: [] };
    delete fixture[key];
    let json = '';
    const code = withFixture(fixture, (f) =>
      main(['--json', '--fixture', f], { out: (s) => (json += s), err: () => {} }),
    );
    assert.equal(code, 1, key);
    const parsed = JSON.parse(json);
    assert.deepEqual(parsed.startable, [], key);
    assert.match(parsed.errors[0], new RegExp(key), key);
  }
});

// 결정 defer-device-gates(#80): `출시 전` 라벨이 붙은 열린 게이트 이슈는 Task 시작과 의존을 막지 않는다.
const later = (id) => openIssue(id, ['human-gate', '출시 전']);

test('release-deferred step gate does not gate its task and code-done task satisfies dependency', () => {
  const m1g = plan(
    1,
    [
      '### Task 1: 화면',
      '- [x] **Step 1:** 테스트',
      '- [ ] **Step 2:** 구현',
      '- [ ] **Step 3: 기기 E2E** [HUMAN-GATE: device, mac]',
    ].join('\n'),
  );
  const m2d = plan(
    2,
    ['### Task 1: 다음', '**Depends on:** M1-T1', '- [ ] **Step 1:** a'].join('\n'),
    '**Depends on:** M1',
  );
  const plans = [parsePlan(m1g, 'm1.md'), parsePlan(m2d, 'm2.md')];
  const gatedNow = computeStatus(base({ plans, issues: [openIssue('M1-T1-S3', ['human-gate'])] }));
  assert.equal(gatedNow.tasks['M1-T1'], 'gated');
  const s = computeStatus(base({ plans, issues: [later('M1-T1-S3')] }));
  assert.equal(s.tasks['M1-T1'], 'ready');
  assert.equal(s.tasks['M2-T1'], 'todo');

  const codeDone = m1g.replace('- [ ] **Step 2:**', '- [x] **Step 2:**');
  const plans2 = [parsePlan(codeDone, 'm1.md'), parsePlan(m2d, 'm2.md')];
  const after = computeStatus(base({ plans: plans2, issues: [later('M1-T1-S3')] }));
  assert.equal(after.tasks['M1-T1'], 'gated');
  assert.equal(after.tasks['M2-T1'], 'ready');
  assert.deepEqual(after.startable, [{ stage: 'M2', tasks: ['M2-T1'] }]);
  // 라벨이 없으면 지금처럼 의존을 막는다.
  const noLabel = computeStatus(base({ plans: plans2, issues: [openIssue('M1-T1-S3', ['human-gate'])] }));
  assert.equal(noLabel.tasks['M2-T1'], 'todo');
  // 이슈가 닫혔는데 Step이 체크되지 않았으면 끝나지 않은 것으로 본다.
  const closed = computeStatus(base({ plans: plans2, issues: [{ ...later('M1-T1-S3'), state: 'CLOSED' }] }));
  assert.equal(closed.tasks['M1-T1'], 'ready');
  assert.equal(closed.tasks['M2-T1'], 'todo');
});

test('release-deferred task-head gate satisfies task dependency', () => {
  const m1h = plan(1, ['### Task 1: 완료 판정 [HUMAN-GATE: device]', '- [ ] **Step 1:** 실기기'].join('\n'));
  const m2d = plan(2, ['### Task 1: 다음', '**Depends on:** M1-T1', '- [ ] **Step 1:** a'].join('\n'));
  const plans = [parsePlan(m1h, 'm1.md'), parsePlan(m2d, 'm2.md')];
  assert.equal(computeStatus(base({ plans, issues: [openIssue('M1-T1', ['human-gate'])] })).tasks['M2-T1'], 'todo');
  const s = computeStatus(base({ plans, issues: [later('M1-T1')] }));
  assert.equal(s.tasks['M1-T1'], 'gated');
  assert.equal(s.tasks['M2-T1'], 'ready');
});

test('account step gate lets code steps start but keeps dependency until closed', () => {
  const m1a = plan(
    1,
    ['### Task 1: 호스팅', '- [ ] **Step 1:** 코드', '- [ ] **Step 2:** 호스팅 반영 [HUMAN-GATE: account]'].join('\n'),
  );
  const m2d = plan(2, ['### Task 1: 다음', '**Depends on:** M1', '- [ ] **Step 1:** a'].join('\n'));
  const issues = [openIssue('M1-T1-S2', ['human-gate'])];
  const s = computeStatus(base({ plans: [parsePlan(m1a, 'm1.md'), parsePlan(m2d, 'm2.md')], issues }));
  assert.equal(s.tasks['M1-T1'], 'ready');
  assert.equal(s.tasks['M2-T1'], 'todo');
  const codeDone = m1a.replace('- [ ] **Step 1:**', '- [x] **Step 1:**');
  const after = computeStatus(base({ plans: [parsePlan(codeDone, 'm1.md'), parsePlan(m2d, 'm2.md')], issues }));
  assert.equal(after.tasks['M1-T1'], 'gated');
  assert.equal(after.tasks['M2-T1'], 'todo');
});

test('legal, money and unlabeled device step gates still gate the task', () => {
  for (const kind of ['legal', 'account, money', 'device']) {
    const p = plan(
      1,
      ['### Task 1: x', '- [ ] **Step 1:** 코드', `- [ ] **Step 2:** 사람 [HUMAN-GATE: ${kind}]`].join('\n'),
    );
    const s = computeStatus(base({ plans: [parsePlan(p, 'm1.md')], issues: [openIssue('M1-T1-S2', ['human-gate'])] }));
    assert.equal(s.tasks['M1-T1'], 'gated', kind);
  }
  const legalLater = plan(
    1,
    ['### Task 1: x', '- [ ] **Step 1:** 코드', '- [ ] **Step 2:** 약관 [HUMAN-GATE: legal]'].join('\n'),
  );
  const s = computeStatus(base({ plans: [parsePlan(legalLater, 'm1.md')], issues: [later('M1-T1-S2')] }));
  assert.equal(s.tasks['M1-T1'], 'gated');
});

test('blocks label on a release-deferred issue still gates its target', () => {
  const m5 = plan(
    5,
    ['### Task 12: 스토어 제출', '- [ ] **Step 1:** a', '', '### Task 13: x', '- [ ] **Step 1:** a'].join('\n'),
  );
  const issue = openIssue('M1-T18', ['human-gate', '출시 전', 'blocks:M5-T12']);
  const s = computeStatus(base({ plans: [parsePlan(m5, 'm5.md')], issues: [issue] }));
  assert.equal(s.tasks['M5-T12'], 'gated');
  assert.equal(s.tasks['M5-T13'], 'ready');
});

test('release label only defers device or mac gates, not account-only ones (#80)', () => {
  const m1a = plan(
    1,
    ['### Task 1: 호스팅', '- [x] **Step 1:** 코드', '- [ ] **Step 2:** 반영 [HUMAN-GATE: account]'].join('\n'),
  );
  const m2d = plan(2, ['### Task 1: 다음', '**Depends on:** M1-T1', '- [ ] **Step 1:** a'].join('\n'));
  const s = computeStatus(
    base({ plans: [parsePlan(m1a, 'm1.md'), parsePlan(m2d, 'm2.md')], issues: [later('M1-T1-S2')] }),
  );
  assert.equal(s.tasks['M1-T1'], 'gated');
  assert.equal(s.tasks['M2-T1'], 'todo');
  // account·device(가족 시험 배포)는 미룰 수 있다.
  const mixed = m1a.replace('[HUMAN-GATE: account]', '[HUMAN-GATE: account, device]');
  const m = computeStatus(
    base({ plans: [parsePlan(mixed, 'm1.md'), parsePlan(m2d, 'm2.md')], issues: [later('M1-T1-S2')] }),
  );
  assert.equal(m.tasks['M2-T1'], 'ready');
});

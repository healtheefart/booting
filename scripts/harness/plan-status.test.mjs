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
  assert.deepEqual(s.startable, [{ stage: 'M1', tasks: ['M1-T2'] }]); // Files 없는 Task는 혼자 돈다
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
  assert.deepEqual(s.startable, [{ stage: 'M2', tasks: ['M2-T1'] }]);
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
  const s = computeStatus(base({ plans, workers: [{ title: 'M2-T1: 문구' }], maxWorkers: 2 }));
  assert.deepEqual(
    s.startable.map((x) => x.stage),
    ['M3'],
  );
  const full = computeStatus(base({ plans, workers: [{ title: 'a' }, { title: 'b' }, { title: 'c' }] }));
  assert.deepEqual(full.startable, []);
});

test('decision and bug sessions do not take worker slots (#107)', () => {
  const plans = [parsePlan(m3, 'm3.md'), parsePlan(m4, 'm4.md'), parsePlan(plan(5, '### Task 1: x\n- [ ] a'), 'm5.md')];
  const waiting = [
    { title: '결정: M2-문구' },
    { title: '결정: M3-pr12' },
    { title: '버그: 채팅 멈춤' },
    { title: '결정: fix-9-x' },
  ];
  const s = computeStatus(base({ plans, workers: waiting }));
  assert.deepEqual(
    s.startable.map((x) => x.stage),
    ['M3', 'M4', 'M5'],
  );
  const busy = computeStatus(base({ plans, workers: [...waiting, { title: 'M6-T1: a' }, { title: '수정: #9 b' }] }));
  assert.deepEqual(
    busy.startable.map((x) => x.stage),
    ['M3'],
  );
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
  assert.match(out, /^시작 가능: M1\(M1-T2\)$/m);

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

// Task 단위 작업자(#201, ADR-0030): Files가 겹치지 않는 Task는 같은 단계에서도 병렬로 시작한다.
const m6 = plan(
  6,
  [
    '### Task 1: 차단',
    '**Files:**',
    '- Create: `supabase/migrations/0413_blocks.sql`, `src/features/social/{block.ts,BlockRow.tsx}`(+test)',
    '- Modify: `app/(modals)/settings.tsx`, M2 `MessageBubble`',
    '- [ ] **Step 1:** a',
    '',
    '### Task 2: 신고',
    '**Files:**',
    '- Create: `supabase/migrations/0414_reports.sql`',
    '- [ ] **Step 1:** a',
    '',
    '### Task 3: 계정 삭제',
    '**Files:**',
    '- Modify: `app/(modals)/settings.tsx`',
    '- [ ] **Step 1:** a',
    '',
    '### Task 4: 후속 묶음',
    '- [ ] **Step 1:** a',
    '',
    '### Task 5: 사진',
    '**Files:**',
    '- Modify: `src/features/social/BlockRow.tsx`',
    '- [ ] **Step 1:** a',
  ].join('\n'),
);

test('parsePlan reads Files tokens with brace expansion, null without Files', () => {
  const p = parsePlan(m6, 'm6.md');
  assert.deepEqual(p.tasks[0].files, [
    'supabase/migrations/0413_blocks.sql',
    'src/features/social/block.ts',
    'src/features/social/BlockRow.tsx',
    'app/(modals)/settings.tsx',
    'MessageBubble',
  ]);
  assert.deepEqual(p.tasks[1].files, ['supabase/migrations/0414_reports.sql']);
  assert.equal(p.tasks[3].files, null);
});

test('tasks with disjoint Files start in parallel, overlapping ones wait', () => {
  const s = computeStatus(base({ plans: [parsePlan(m6, 'm6.md')] }));
  // T1 먼저, T2는 겹치지 않아 같이, T3·T5는 T1과 겹침, T4는 Files가 없어 혼자만 돈다.
  assert.deepEqual(s.startable, [
    { stage: 'M6', tasks: ['M6-T1'] },
    { stage: 'M6', tasks: ['M6-T2'] },
  ]);
});

test('task-titled worker marks only its task running and blocks overlapping tasks', () => {
  const s = computeStatus(base({ plans: [parsePlan(m6, 'm6.md')], workers: [{ title: 'M6-T1: 차단' }] }));
  assert.equal(s.tasks['M6-T1'], 'running');
  assert.equal(s.tasks['M6-T2'], 'ready');
  assert.deepEqual(s.startable, [{ stage: 'M6', tasks: ['M6-T2'] }]);
});

test('task branch PR marks its task open without 끝낸 Task section', () => {
  const s = computeStatus(
    base({ plans: [parsePlan(m6, 'm6.md')], prs: [{ number: 9, branch: 'm6/t2-reports', body: '## 요약\n' }] }),
  );
  assert.equal(s.tasks['M6-T2'], 'open');
  assert.deepEqual(s.startable, [{ stage: 'M6', tasks: ['M6-T1'] }]);
});

test('task without Files runs alone in its stage', () => {
  const done = m6
    .replace(/(### Task 1:[\s\S]*?)- \[ \]/, '$1- [x]')
    .replace(/(### Task 2:[\s\S]*?)- \[ \]/, '$1- [x]')
    .replace(/(### Task 3:[\s\S]*?)- \[ \]/, '$1- [x]')
    .replace(/(### Task 5:[\s\S]*?)- \[ \]/, '$1- [x]');
  const alone = computeStatus(base({ plans: [parsePlan(done, 'm6.md')] }));
  assert.deepEqual(alone.startable, [{ stage: 'M6', tasks: ['M6-T4'] }]);
  const busy = computeStatus(
    base({
      plans: [parsePlan(done.replace(/(### Task 5:[\s\S]*?)- \[x\]/, '$1- [ ]'), 'm6.md')],
      workers: [{ title: 'M6-T5: 사진' }],
    }),
  );
  assert.equal(busy.tasks['M6-T4'], 'ready');
  assert.deepEqual(busy.startable, []);
});

test('legacy stage worker title and stage branch still block the whole stage', () => {
  const plans = [parsePlan(m6, 'm6.md')];
  assert.deepEqual(computeStatus(base({ plans, workers: [{ title: 'M6: 리디자인' }] })).startable, []);
  assert.deepEqual(computeStatus(base({ plans, prs: [{ number: 3, branch: 'm6/redesign', body: '' }] })).startable, []);
});

test('CLI --show prints the task section, plan Depends on and related handoff lines only', () => {
  const text = [
    '# M6 계획',
    '',
    '**단계:** M6',
    '**Depends on:** M5',
    '',
    '### Task 1: 차단',
    '- [ ] **Step 1:** 차단 테스트',
    '',
    '### Task 2: 신고',
    '**Depends on:** M6-T1',
    '- [ ] **Step 1:** 신고 테스트',
    '',
    '### Task 3: 기타',
    '- [ ] **Step 1:** 기타',
    '',
    '## 진행',
    '- 2026-12-01 M6-T1 끝',
    '- 2026-12-01 관계없는 줄',
    '## 알게 된 것',
    '- M6-T2 대상: 신고 사유 열거형 이름은 report_reason',
    '- Task 3 대상: 무관',
    '## 결정 기록',
    '- (M6-T2) 자동 숨김은 3건',
    '## 막힌 것 / 물을 것',
    '- 없음',
    '## 보안 검토',
    '- M6-T2 이 줄은 네 절 밖이라 나오지 않는다',
  ].join('\n');
  let out = '';
  const code = withFixture({ plans: [{ file: 'm6.md', text }] }, (f) =>
    main(['--fixture', f, '--show', 'M6-T2'], {
      runner: () => {
        throw new Error('외부 명령을 부르면 안 됨');
      },
      out: (s) => (out += s),
      err: () => {},
    }),
  );
  assert.equal(code, 0);
  assert.match(out, /\*\*Depends on:\*\* M5/);
  assert.match(out, /### Task 2: 신고\n\*\*Depends on:\*\* M6-T1\n- \[ \] \*\*Step 1:\*\* 신고 테스트/);
  assert.doesNotMatch(out, /차단 테스트|### Task 3/);
  // 자기 ID와 의존 Task(M6-T1) ID를 언급한 네 절 줄만.
  assert.match(out, /M6-T1 끝/);
  assert.match(out, /report_reason/);
  assert.match(out, /자동 숨김은 3건/);
  assert.match(out, /Task 2|M6-T2/);
  assert.doesNotMatch(out, /관계없는 줄|Task 3 대상|네 절 밖/);

  let err = '';
  const missing = withFixture({ plans: [{ file: 'm6.md', text }] }, (f) =>
    main(['--fixture', f, '--show', 'M6-T9'], { out: () => {}, err: (s) => (err += s) }),
  );
  assert.equal(missing, 1);
  assert.match(err, /M6-T9/);
});

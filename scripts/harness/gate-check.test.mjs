import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkGateIssues, checkGateTable, extractGates, GATE_COLUMNS, main } from './gate-check.mjs';

const PLAN = [
  '# M1',
  '',
  '**단계:** M1',
  '',
  '### Task 1: 로그인 [HUMAN-GATE: account, device]',
  '',
  '- [ ] **Step 1:** 코드 작성',
  '- [x] **Step 2:** 실기기 확인 [HUMAN-GATE: device]',
  '',
  '### Task 2: 다른 일',
  '',
  '```',
  '### Task 9: 펜스 [HUMAN-GATE: mac]',
  '- [ ] **Step 1:** x [HUMAN-GATE: mac]',
  '```',
  '- [ ] **Step 1:** 일반 [HUMAN-GATE: mac]',
].join('\n');

test('extractGates reads task and step tags', () => {
  const g = extractGates(PLAN, 1);
  assert.deepEqual(
    g.map((x) => [x.id, x.task, x.step, x.kinds, x.line]),
    [
      ['M1-T1', 1, null, ['account', 'device'], 5],
      ['M1-T1-S2', 1, 2, ['device'], 8],
      ['M1-T2-S1', 2, 1, ['mac'], 16],
    ],
  );
});

test('extractGates ignores fenced tags and handles CRLF', () => {
  const ids = extractGates(PLAN.replace(/\n/g, '\r\n'), 1).map((x) => x.id);
  assert.deepEqual(ids, ['M1-T1', 'M1-T1-S2', 'M1-T2-S1']);
});

test('extractGates rejects unknown kind', () => {
  assert.throws(() => extractGates('### Task 1: a [HUMAN-GATE: phone]', 3), /phone/);
  assert.throws(() => extractGates('### Task 1: a [HUMAN-GATE: ]', 3), /빈 값/);
});

const gates = [
  { id: 'M1-T1', task: 1, step: null, kinds: ['device'], line: 5 },
  { id: 'M1-T1-S2', task: 1, step: 2, kinds: ['device'], line: 8 },
];
const row = (id, state, blocks, issue) => [id, 'M1', state, blocks, '산출물', issue];

test('checkGateTable reports missing gate id', () => {
  const p = checkGateTable(gates, [row('M1-T1', '완료', '', '')], { final: false });
  assert.equal(p.length, 1);
  assert.match(p[0], /M1-T1-S2/);
  assert.deepEqual(checkGateTable(gates, [row('M1-T1', '`완료`', '', ''), row('M1-T1-S2', '완료', '', '')], {}), []);
  assert.match(checkGateTable(gates.slice(0, 1), [row('M1-T1', '보류', '', '')], {})[0], /상태/);
});

test('final requires issue number on 남음', () => {
  const rows = [row('M1-T1', '남음', 'M2', ''), row('M1-T1-S2', '남음', 'M2', '#7')];
  assert.deepEqual(checkGateTable(gates, rows, { final: false }), []);
  const p = checkGateTable(gates, rows, { final: true });
  assert.equal(p.length, 1);
  assert.match(p[0], /M1-T1:/);
});

const issue = (over = {}) => ({
  number: 7,
  state: 'OPEN',
  labels: [{ name: 'human-gate' }, { name: 'blocks:M2' }],
  body: '<!-- harness-id: M1-T1 -->\n본문',
  ...over,
});

test('checkGateIssues detects closed issue and wrong blocks label', () => {
  const rows = [row('M1-T1', '남음', 'M2', '#7'), row('M1-T1-S2', '완료', '', '')];
  assert.deepEqual(checkGateIssues(rows, [issue()]), []);
  assert.match(checkGateIssues(rows, [issue({ state: 'CLOSED' })])[0], /열려 있지/);
  assert.match(checkGateIssues(rows, [issue({ labels: ['blocks:M3'] })])[0], /blocks/);
  assert.match(checkGateIssues(rows, [issue({ body: '<!-- harness-id: M1-T2 -->' })])[0], /harness-id/);
  assert.match(checkGateIssues(rows, [])[0], /찾지 못/);
});

// CLI
const plansOf = (dir) => join(dir, 'docs', 'superpowers', 'plans');
function repo(branch, planText, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gc-'));
  const git = (...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@e.x');
  git('config', 'user.name', 't');
  mkdirSync(plansOf(dir), { recursive: true });
  writeFileSync(join(plansOf(dir), '2026-m1.md'), planText);
  for (const [f, t] of Object.entries(extra)) writeFileSync(join(plansOf(dir), f), t);
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  git('checkout', '-q', '-b', branch);
  return dir;
}
const cli = (argv, deps = {}) => {
  let o = '';
  let e = '';
  const code = main(argv, { out: (s) => (o += s), err: (s) => (e += s), ...deps });
  return { code, o, e };
};
const TABLE = [
  '',
  '## HUMAN-GATE 상태',
  '',
  `| ${GATE_COLUMNS.join(' | ')} |`,
  '|---|---|---|---|---|---|',
  '| M1-T1 | M1 | 남음 | M2 | 로그인 | #7 |',
  '| M1-T1-S2 | M1 | 완료 | | | |',
  '| M1-T2-S1 | M1 | 완료 | | | |',
].join('\n');

test('cli skips non-worker branch and passes work-in-progress', () => {
  const dir = repo('harness/x', PLAN);
  const dir2 = repo('m1/core', PLAN);
  try {
    assert.match(cli(['--root', dir]).o, /^건너뜀 gate-check/);
    const r = cli(['--root', dir2]);
    assert.deepEqual([r.code, r.o], [0, '통과 gate-check (작업 중: HUMAN-GATE 상태 표 아직 없음)\n']);
    const f = cli(['--root', dir2, '--final']);
    assert.equal(f.code, 1);
    assert.match(f.e, /HUMAN-GATE 상태/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(dir2, { recursive: true, force: true });
  }
});

test('cli passes with no gates and checks table with --issues', () => {
  const none = repo('m1/core', '# M1\n\n**단계:** M1\n\n### Task 1: a\n');
  const dir = repo('m1/core', PLAN + TABLE);
  const calls = [];
  const runner = (cmd, args, o) => {
    if (cmd !== 'gh') return spawnSync(cmd, args, { ...o, encoding: 'utf8' });
    calls.push([args.join(' '), o?.cwd]);
    return { status: 0, stdout: JSON.stringify([issue()]), stderr: '' };
  };
  try {
    assert.equal(cli(['--root', none, '--final']).code, 0);
    assert.equal(cli(['--root', dir, '--final', '--base', 'main']).code, 0);
    const r = cli(['--root', dir, '--final', '--issues'], { runner });
    assert.deepEqual([r.code, r.o], [0, '통과 gate-check\n']);
    assert.match(calls[0][0], /^issue list --state all --limit 500 --json number,state,labels,body$/);
    assert.equal(calls[0][1], resolve(dir));
    const closed = cli(['--root', dir, '--issues'], {
      runner: (cmd, a, o) =>
        cmd === 'gh'
          ? { status: 0, stdout: JSON.stringify([issue({ state: 'CLOSED' })]), stderr: '' }
          : spawnSync(cmd, a, { ...o, encoding: 'utf8' }),
    });
    assert.equal(closed.code, 1);
    const down = cli(['--root', dir, '--issues'], {
      runner: (cmd, a, o) =>
        cmd === 'gh' ? { status: 1, stdout: '', stderr: 'x' } : spawnSync(cmd, a, { ...o, encoding: 'utf8' }),
    });
    assert.equal(down.code, 1);
    assert.match(down.e, /gh 조회 실패/);
  } finally {
    rmSync(none, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cli --list prints ids and lines for staged plans, errors on unknown kind', () => {
  const dir = repo('harness/x', PLAN, {
    '2026-m2.md': '# M2\n\n**단계:** M2\n\n### Task 3: x [HUMAN-GATE: mac]\n',
    'other.md': '### Task 1: no stage [HUMAN-GATE: mac]\n',
  });
  try {
    const all = cli(['--root', dir, '--list']);
    assert.equal(all.code, 0);
    assert.equal(all.o, 'M1-T1\t5\nM1-T1-S2\t8\nM1-T2-S1\t16\nM2-T3\t5\n');
    assert.equal(cli(['--root', dir, '--list', '--stage', 'M2']).o, 'M2-T3\t5\n');
    writeFileSync(join(plansOf(dir), 'bad.md'), '**단계:** M3\n\n### Task 1: x [HUMAN-GATE: phone]\n');
    const bad = cli(['--root', dir, '--list']);
    assert.equal(bad.code, 1);
    assert.match(bad.e, /phone/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cli argument errors exit 2 and git failure exits 1', () => {
  assert.equal(cli(['--bogus']).code, 2);
  assert.equal(cli(['--stage', 'M1']).code, 2);
  assert.equal(cli(['--list', '--stage', 'x']).code, 2);
  assert.equal(cli(['--root']).code, 2);
  const r = cli(['--root', tmpdir()], { runner: () => ({ status: 1, stdout: '', stderr: 'x' }) });
  assert.equal(r.code, 1);
});

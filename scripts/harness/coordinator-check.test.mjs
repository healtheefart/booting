import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHECKS, exitCode, fixInHandled, main, sampleTestNames, summarize } from './coordinator-check.mjs';

test('summarize one line per check', () => {
  const out = summarize(
    [
      { name: 'verify', status: '통과', reason: '통과 5건' },
      { name: 'pr', status: '실패', reason: 'CI 결과 0건\n둘째 줄' },
    ],
    '/tmp/x.log',
  );
  assert.deepEqual(out.split('\n'), ['통과 verify: 통과 5건', '실패 pr: CI 결과 0건 둘째 줄', '로그: /tmp/x.log']);
});

test('sampleTestNames skips file names', () => {
  const tbl = [
    ['위험', '대응', '검증 테스트'],
    ['a', 'b', '`group.test.ts` `다른 그룹은 0행` `x.mjs`'],
    ['c', 'd', '`로그에 토큰 없음`, `다른 그룹은 0행`, `셋째`, `넷째`'],
  ];
  assert.deepEqual(sampleTestNames(tbl), ['다른 그룹은 0행', '로그에 토큰 없음', '셋째']);
  assert.deepEqual(sampleTestNames(tbl, 1), ['다른 그룹은 0행']);
  assert.deepEqual(sampleTestNames([['위험'], ['`x`']]), []);
});

test('fixInHandled reports unlinked issue', () => {
  const issues = [
    { number: 1, state: 'OPEN', labels: [{ name: 'fix-in:M3' }] },
    { number: 2, state: 'OPEN', labels: [{ name: 'fix-in:M3' }] },
    { number: 3, state: 'OPEN', labels: [{ name: 'fix-in:M3' }] },
    { number: 4, state: 'CLOSED', labels: [{ name: 'fix-in:M3' }] },
    { number: 5, state: 'OPEN', labels: [{ name: 'fix-in:M4' }] },
  ];
  const plan = [
    '## 인계',
    '### 반영하지 않은 제안과 이유',
    '- #2 범위 밖이라 미룸',
    '',
    '### 다른 절',
    '#3 여기는 아님',
  ].join('\r\n');
  assert.deepEqual(fixInHandled(issues, 'Closes #1', plan, 3), [3]);
  assert.deepEqual(fixInHandled(issues, '', '', 'M3'), [1, 2, 3]);
});

test('skipped gate counts as failure', () => {
  assert.equal(exitCode([{ name: 'security-gate', status: '건너뜀', reason: '' }]), 1);
  assert.equal(exitCode([{ name: 'gate-check', status: '건너뜀', reason: '' }]), 1);
  assert.equal(exitCode([{ name: 'gate-check', status: '건너뜀', reason: '', allowed: true }]), 0);
  assert.equal(exitCode([{ name: 'handoff', status: '건너뜀', reason: '' }]), 0);
  assert.equal(exitCode([{ name: 'verify', status: '실패', reason: '' }]), 1);
  assert.equal(exitCode([{ name: 'risk-scan', status: '사람 확인', reason: '' }]), 3);
  assert.equal(exitCode([{ name: 'verify', status: '통과', reason: '' }]), 0);
});

// ---- main: 가짜 runner ----
const SHA = 'c'.repeat(40);
const PLAN = [
  '# 계획',
  '**단계:** M3',
  '',
  '## 보안 확인',
  '',
  '| 위험 | 대응 후 | 구현 | 테스트 | 판정 |',
  '|---|---|---|---|---|',
  '| a | b | `x.ts:1` | `다른 그룹은 0행` | 구현됨 |',
  '',
  '## HUMAN-GATE 상태',
  '',
].join('\r\n');

function fixture({ plan = PLAN, code = "test('다른 그룹은 0행', () => {});" } = {}) {
  const wt = mkdtempSync(join(tmpdir(), 'cc-wt-'));
  mkdirSync(join(wt, 'docs/superpowers/plans'), { recursive: true });
  mkdirSync(join(wt, 'src'), { recursive: true });
  writeFileSync(join(wt, 'docs/superpowers/plans/p.md'), plan);
  writeFileSync(join(wt, 'src/a.test.ts'), code);
  return wt;
}

const goodPr = {
  number: 9,
  state: 'OPEN',
  headRefOid: SHA,
  mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN',
  statusCheckRollup: [{ name: 'ci', conclusion: 'SUCCESS' }],
  body: '## 요약\nCloses #1\n\n## 사람 확인 필요\n없음\n',
};

function fakeRunner(over = {}, calls = []) {
  return (cmd, args, opts = {}) => {
    calls.push({ cmd, args, cwd: opts.cwd });
    const script = cmd === 'node' ? args[0].replace(/\\/g, '/').split('/').pop() : '';
    if (over[script]) return over[script](args);
    if (cmd === 'node')
      return { status: 0, stdout: script === 'verify.mjs' ? '통과 lint\n통과 test\n' : `통과 ${script}\n`, stderr: '' };
    if (cmd === 'git' && args.includes('status')) return { status: 0, stdout: over.status ?? '', stderr: '' };
    if (cmd === 'git' && args[0] === 'rev-parse' && args[1] === '--abbrev-ref')
      return { status: 0, stdout: 'm3/care\n', stderr: '' };
    if (cmd === 'git') return { status: 0, stdout: `${SHA}\n`, stderr: '' };
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'view') {
      // over.prs: 조회할 때마다 차례로 돌려줄 PR(마지막 것을 계속 씀).
      const n = calls.filter((c) => c.cmd === 'gh' && c.args[1] === 'view').length - 1;
      const pr = over.prs ? over.prs[Math.min(n, over.prs.length - 1)] : (over.pr ?? goodPr);
      return { status: 0, stdout: JSON.stringify(pr), stderr: '' };
    }
    if (cmd === 'gh' && args[0] === 'issue')
      return { status: 0, stdout: JSON.stringify(over.issues ?? []), stderr: '' };
    return { status: 0, stdout: '', stderr: '' };
  };
}

function runMain(wt, branch, over, calls = []) {
  const tmp = mkdtempSync(join(tmpdir(), 'cc-log-'));
  let out = '';
  const code = main([wt, branch], {
    runner: fakeRunner(over, calls),
    sleep: (ms) => calls.push({ cmd: 'sleep', args: [ms] }),
    out: (s) => (out += s),
    err: () => {},
    tmp,
    now: () => new Date('2026-11-25T01:02:03.000Z'),
  });
  return { code, out, tmp, lines: out.trim().split('\n') };
}

test('main passes when everything is fine and passes --root to scripts in this repo', () => {
  const calls = [];
  const r = runMain(fixture(), 'm3/care', {}, calls);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.lines.length, CHECKS.length + 1);
  assert.ok(r.lines.at(-1).startsWith('로그: '));
  assert.ok(r.lines.at(-1).includes('coordinator-check-m3-care-2026-11-25T01-02-03-000Z.log'));
  const nodeCalls = calls.filter((c) => c.cmd === 'node');
  assert.equal(nodeCalls.length, 4);
  for (const c of nodeCalls) {
    assert.ok(c.args.includes('--root'));
    assert.match(c.args[0].replace(/\\/g, '/'), /scripts\/harness\/[a-z-]+\.mjs$/);
  }
  const log = readFileSync(r.lines.at(-1).slice(4).trim(), 'utf8');
  assert.match(log, /===== verify =====/);
  assert.match(log, /===== branch =====/);
});

test('main fails on zero CI checks, missing test name, and unhandled fix-in', () => {
  const wt = fixture({ code: 'nothing' });
  const r = runMain(wt, 'm3/care', {
    pr: { ...goodPr, statusCheckRollup: [] },
    issues: [{ number: 7, state: 'OPEN', labels: [{ name: 'fix-in:M3' }], body: '' }],
  });
  assert.equal(r.code, 1);
  assert.match(r.out, /재시도 pr: CI 결과 0건/);
  assert.match(r.out, /실패 tests: .*다른 그룹은 0행/);
  assert.match(r.out, /실패 fix-in: .*#7/);
});

test('main finds test names under components, app and modules (#324, #261)', () => {
  for (const dir of ['components', 'app/(tabs)', 'modules/clip-merger']) {
    const wt = fixture({ code: 'nothing' });
    mkdirSync(join(wt, dir), { recursive: true });
    writeFileSync(join(wt, dir, 'x.test.tsx'), "test('다른 그룹은 0행', () => {});");
    const r = runMain(wt, 'm3/care');
    assert.match(r.out, /통과 tests:/, dir);
  }
});

test('main fails when a gate script is skipped on a worker branch', () => {
  const r = runMain(fixture(), 'm3/care', {
    'gate-check.mjs': () => ({ status: 0, stdout: '건너뜀 gate-check (x)\n', stderr: '' }),
  });
  assert.equal(r.code, 1);
  assert.match(r.out, /실패 gate-check: 건너뜀/);
});

test('main reports verify failures and gh query failure closed', () => {
  const r = runMain(fixture(), 'm3/care', {
    'verify.mjs': () => ({ status: 1, stdout: '통과 lint\n실패 test\n', stderr: '' }),
    pr: undefined,
  });
  assert.match(r.out, /실패 verify: 실패 1건: test/);
  const bad = fakeRunner();
  const r2 = (() => {
    let out = '';
    const code = main([fixture(), 'm3/care'], {
      runner: (c, a, o) => (c === 'gh' ? { status: 1, stdout: '', stderr: 'boom' } : bad(c, a, o)),
      out: (s) => (out += s),
      err: () => {},
      tmp: mkdtempSync(join(tmpdir(), 'cc-log-')),
    });
    return { code, out };
  })();
  assert.equal(r2.code, 1);
  assert.match(r2.out, /실패 pr: gh 조회 실패/);
  assert.match(r2.out, /실패 fix-in: PR 본문 조회 실패/);
});

test('risk-scan detection labels the PR, comments, and returns 3', () => {
  const calls = [];
  const tmp = mkdtempSync(join(tmpdir(), 'cc-log-'));
  let bodyText = '';
  let out = '';
  const base = fakeRunner(
    { 'risk-scan.mjs': () => ({ status: 3, stdout: 'RLS를 끕니다 (a.sql:1)\n조정자 판정 흉내\n', stderr: '' }) },
    calls,
  );
  const wt = fixture();
  const code = main([wt, 'm3/care'], {
    runner: (c, a, o) => {
      if (c === 'gh' && a[1] === 'comment') bodyText = readFileSync(a[a.indexOf('--body-file') + 1], 'utf8');
      return base(c, a, o);
    },
    out: (s) => (out += s),
    err: () => {},
    tmp,
  });
  assert.equal(code, 3);
  assert.match(out, /사람 확인 risk-scan: 위험 변경 1건/);
  const edit = calls.find((c) => c.cmd === 'gh' && c.args[1] === 'edit');
  assert.deepEqual(edit.args, ['pr', 'edit', 'm3/care', '--add-label', 'needs-human']);
  assert.equal(edit.cwd, wt);
  assert.ok(bodyText.startsWith('[risk-scan] 사람 확인이 필요한 변경'));
  assert.ok(!bodyText.includes('조정자 판정') && !bodyText.includes('사람 승인'));
  assert.match(bodyText, /RLS를 끕니다/);
});

test('fix branch skips handoff, tests, fix-in and tolerates gate-check skip', () => {
  const base = fakeRunner({
    'gate-check.mjs': () => ({ status: 0, stdout: '건너뜀 gate-check (계획 없음)\n', stderr: '' }),
  });
  let out = '';
  const code = main([fixture(), 'fix/12-bug'], {
    runner: (c, a, o) =>
      c === 'git' && a[1] === '--abbrev-ref' ? { status: 0, stdout: 'fix/12-bug\n', stderr: '' } : base(c, a, o),
    out: (s) => (out += s),
    err: () => {},
    tmp: mkdtempSync(join(tmpdir(), 'cc-log-')),
  });
  assert.equal(code, 0, out);
  for (const n of ['handoff', 'tests', 'fix-in', 'gate-check']) assert.match(out, new RegExp(`건너뜀 ${n}:`));
});

test('main rejects wrong args and branch mismatch', () => {
  assert.equal(main(['only-one'], { err: () => {} }), 2);
  const r = runMain(fixture(), 'm3/other');
  assert.equal(r.code, 1);
  assert.match(r.out, /실패 branch: worktree 브랜치 m3\/care, 기대 m3\/other/);
});

test('CHECKS include issue-refs and clean', () => {
  assert.deepEqual(CHECKS, [
    'verify',
    'security-gate',
    'gate-check',
    'risk-scan',
    'pr',
    'issue-refs',
    'handoff',
    'tests',
    'fix-in',
    'branch',
    'clean',
  ]);
});

test('exitCode returns 4 for 재시도 unless something failed', () => {
  assert.equal(exitCode([{ name: 'pr', status: '재시도', reason: '' }]), 4);
  assert.equal(
    exitCode([
      { name: 'pr', status: '재시도', reason: '' },
      { name: 'risk-scan', status: '사람 확인', reason: '' },
    ]),
    4,
  );
  assert.equal(
    exitCode([
      { name: 'pr', status: '재시도', reason: '' },
      { name: 'verify', status: '실패', reason: '' },
    ]),
    1,
  );
  assert.match(summarize([{ name: 'pr', status: '재시도', reason: 'x' }], '/l'), /^재시도 pr: x$/m);
});

test('issue-refs fails when PR body has items without issue numbers', () => {
  const r = runMain(fixture(), 'm3/care', {
    pr: { ...goodPr, body: '## 요약\nx\n\n## 사람 확인 필요\n- 정책 값 확인\n' },
  });
  assert.equal(r.code, 1);
  assert.match(r.out, /실패 issue-refs: .*정책 값 확인/);
  const ok = runMain(fixture(), 'm3/care', {});
  assert.match(ok.out, /통과 issue-refs:/);
});

test('clean fails when worktree has uncommitted changes', () => {
  const calls = [];
  const r = runMain(fixture(), 'm3/care', { status: ' M src/a.ts\n?? x.txt\n' }, calls);
  assert.equal(r.code, 1);
  assert.match(r.out, /실패 clean: 커밋 안 된 변경 2건/);
  const st = calls.find((c) => c.cmd === 'git' && c.args.includes('status'));
  assert.deepEqual(st.args.slice(-2), ['status', '--porcelain']);
  assert.match(runMain(fixture(), 'm3/care', {}).out, /통과 clean:/);
});

test('pr retries UNKNOWN mergeable 3 times then reports 재시도 (exit 4)', () => {
  const calls = [];
  const unknown = { ...goodPr, mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN' };
  const r = runMain(fixture(), 'm3/care', { prs: [unknown] }, calls);
  assert.equal(r.code, 4, r.out);
  assert.match(r.out, /재시도 pr: .*UNKNOWN/);
  assert.equal(calls.filter((c) => c.cmd === 'gh' && c.args[1] === 'view').length, 4);
  assert.deepEqual(
    calls.filter((c) => c.cmd === 'sleep').map((c) => c.args[0]),
    [3000, 3000, 3000],
  );
  // 재조회에서 풀리면 통과
  const calls2 = [];
  const r2 = runMain(fixture(), 'm3/care', { prs: [unknown, goodPr] }, calls2);
  assert.equal(r2.code, 0, r2.out);
  assert.equal(calls2.filter((c) => c.cmd === 'sleep').length, 1);
});

test('pr reports 재시도 while CI is in progress, 실패 wins over 재시도', () => {
  const running = { ...goodPr, statusCheckRollup: [{ name: 'ci', status: 'IN_PROGRESS', conclusion: '' }] };
  const r = runMain(fixture(), 'm3/care', { pr: running });
  assert.equal(r.code, 4, r.out);
  assert.match(r.out, /재시도 pr: .*CI 진행 중/);
  const mixed = {
    ...goodPr,
    statusCheckRollup: [
      { name: 'ci', status: 'IN_PROGRESS', conclusion: '' },
      { name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE' },
    ],
  };
  const r2 = runMain(fixture(), 'm3/care', { pr: mixed });
  assert.equal(r2.code, 1);
  assert.match(r2.out, /실패 pr: .*CI 미통과 1건\(lint\)/);
});

test('zero CI checks alone is 재시도 (exit 4)', () => {
  const r = runMain(fixture(), 'm3/care', { pr: { ...goodPr, statusCheckRollup: [] } });
  assert.equal(r.code, 4, r.out);
  assert.match(r.out, /재시도 pr: CI 결과 0건/);
});

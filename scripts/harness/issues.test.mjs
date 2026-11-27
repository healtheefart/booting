import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildIssue, ensureIssue, fillGateTable, harnessId, listIssues, main } from './issues.mjs';

const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });

/** 호출을 기록하는 가짜 runner. list는 기존 이슈 배열. */
function fake({ list = [], createOut = 'https://github.com/o/r/issues/42\n', fail = null } = {}) {
  const calls = [];
  const runner = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (fail && fail(args)) return { status: 1, stdout: '', stderr: 'boom' };
    if (args[0] === 'issue' && args[1] === 'list') return ok(JSON.stringify(list));
    if (args[0] === 'issue' && args[1] === 'create') return ok(createOut);
    return ok();
  };
  return { runner, calls };
}

const gate = { id: 'M3-T9-S1', title: '실기기 확인', stage: 'M3', blocks: ['M4', 'M5-T2'], body: '본문' };

test('buildIssue gate title and labels', () => {
  const b = buildIssue('gate', gate);
  assert.equal(b.title, '[HG M3-T9-S1] 실기기 확인');
  assert.deepEqual(b.labels, ['human-gate', 'stage:M3', 'blocks:M4', 'blocks:M5-T2']);
  assert.equal(b.body.split('\n')[0], '<!-- harness-id: M3-T9-S1 -->');
  assert.equal(harnessId(b.body), 'M3-T9-S1');
});

test('buildIssue deferred and bug labels', () => {
  const d = buildIssue('deferred', { id: 'M2-badge', title: '배지', stage: 'M2', body: 'x' });
  assert.equal(d.title, '[결정 미룸 M2-badge] 배지');
  assert.deepEqual(d.labels, ['decision-deferred', 'stage:M2']);
  const bug = buildIssue('bug', { id: 'b1', title: '깨짐', fixIn: 'none', body: 'x' });
  assert.equal(bug.title, '[버그] 깨짐');
  assert.deepEqual(bug.labels, ['bug', 'fix-in:none']);
});

test('buildIssue followup none has plain prefix', () => {
  const f = buildIssue('followup', { id: 'f1', title: '증상', fixIn: 'none', foundIn: 'M3', body: 'x' });
  assert.equal(f.title, '[후속] 증상');
  assert.deepEqual(f.labels, ['follow-up', 'fix-in:none', 'found-in:M3']);
  const g = buildIssue('followup', { id: 'f2', title: '증상', fixIn: 'M5', foundIn: 'M3', body: 'x' });
  assert.equal(g.title, '[후속 M5] 증상');
});

test('buildIssue rejects email in body and title', () => {
  assert.throws(() => buildIssue('gate', { ...gate, body: '연락 a@b.co' }), /이메일이 든 본문/);
  assert.throws(() => buildIssue('gate', { ...gate, title: 'a@b.co' }), /이메일/);
});

test('buildIssue rejects missing fields and bad labels', () => {
  assert.throws(() => buildIssue('gate', { ...gate, stage: undefined }), /stage/);
  assert.throws(() => buildIssue('gate', { ...gate, blocks: ['x y'] }), /blocks/);
  assert.throws(() => buildIssue('nope', gate), /종류/);
});

test('harnessId returns null without marker', () => {
  assert.equal(harnessId('없음'), null);
  assert.equal(harnessId('<!-- harness-id: A-1 -->\r\n본문'), 'A-1');
});

test('ensureIssue reuses open issue with same harness-id', () => {
  const { runner, calls } = fake({
    list: [
      {
        number: 7,
        state: 'OPEN',
        labels: [{ name: 'human-gate' }, { name: 'stage:M3' }, { name: 'blocks:M4' }],
        body: '<!-- harness-id: M3-T9-S1 -->\nx',
      },
    ],
  });
  const r = ensureIssue('gate', gate, runner);
  assert.deepEqual(r, { number: 7, created: false });
  assert.ok(!calls.some((c) => c[1] === 'issue' && c[2] === 'create'));
  const edits = calls.filter((c) => c[1] === 'issue' && c[2] === 'edit');
  assert.deepEqual(edits, [['gh', 'issue', 'edit', '7', '--add-label', 'blocks:M5-T2']]);
});

test('ensureIssue throws on closed same id', () => {
  const { runner } = fake({
    list: [{ number: 9, state: 'CLOSED', labels: [], body: '<!-- harness-id: M3-T9-S1 -->' }],
  });
  assert.throws(() => ensureIssue('gate', gate, runner), /같은 ID의 닫힌 이슈 #9/);
});

test('ensureIssue creates labels then issue', () => {
  const { runner, calls } = fake();
  const r = ensureIssue('gate', gate, runner);
  assert.deepEqual(r, { number: 42, created: true });
  const labelCalls = calls.filter((c) => c[1] === 'label');
  assert.deepEqual(
    labelCalls.map((c) => c[3]),
    ['human-gate', 'stage:M3', 'blocks:M4', 'blocks:M5-T2'],
  );
  assert.ok(labelCalls.every((c) => c.includes('--force')));
  const li = calls.findIndex((c) => c[1] === 'issue' && c[2] === 'create');
  assert.ok(li > calls.findLastIndex((c) => c[1] === 'label'));
  const c = calls[li];
  assert.equal(c[c.indexOf('--title') + 1], '[HG M3-T9-S1] 실기기 확인');
  assert.equal(c.filter((x) => x === '--label').length, 4);
  assert.ok(c.includes('--body-file'));
});

test('ensureIssue removes temp body file and fails on bad url', () => {
  let path;
  const { runner } = fake({ createOut: 'created' });
  const wrapped = (cmd, args) => {
    if (args[1] === 'create') path = args[args.indexOf('--body-file') + 1];
    return runner(cmd, args);
  };
  assert.throws(() => ensureIssue('gate', gate, wrapped), /이슈 번호/);
  assert.ok(path && !existsSync(path));
});

test('ensureIssue propagates gh failure', () => {
  const { runner } = fake({ fail: (a) => a[1] === 'create' });
  assert.throws(() => ensureIssue('gate', gate, runner), /gh/);
  const f2 = fake({ fail: (a) => a[1] === 'list' });
  assert.throws(() => ensureIssue('gate', gate, f2.runner), /gh 조회 실패/);
});

test('listIssues passes labels and limits', () => {
  const { runner, calls } = fake({ list: [] });
  listIssues(runner, ['human-gate']);
  assert.deepEqual(calls[0], [
    'gh',
    'issue',
    'list',
    '--state',
    'all',
    '--limit',
    '500',
    '--json',
    'number,title,state,labels,body',
    '--label',
    'human-gate',
  ]);
});

const PLAN = [
  '# P',
  '',
  '**단계:** M3',
  '',
  '## HUMAN-GATE 상태',
  '',
  '| ID | 단계 | 상태 | blocks | 산출물 | 이슈 |',
  '|---|---|---|---|---|---|',
  '| M3-T9-S1 | M3 | 남음 | M4 | 실측 문서 | |',
  '| M3-T2 | M3 | 완료 | | | |',
  '',
  '## 다음',
  '',
];

test('fillGateTable writes numbers into 이슈 column', () => {
  const out = fillGateTable(PLAN.join('\n'), new Map([['M3-T9-S1', 12]]));
  const lines = out.split('\n');
  assert.equal(lines[8], '| M3-T9-S1 | M3 | 남음 | M4 | 실측 문서 | #12 |');
  assert.equal(lines[9], PLAN[9]);
  assert.equal(lines.length, PLAN.length);
});

test('fillGateTable keeps CRLF', () => {
  const out = fillGateTable(PLAN.join('\r\n'), new Map([['M3-T9-S1', 12]]));
  assert.ok(out.includes('| #12 |\r\n'));
  assert.ok(!/[^\r]\n/.test(out));
});

test('fillGateTable throws without state section', () => {
  assert.throws(() => fillGateTable('# x', new Map([['a', 1]])), /HUMAN-GATE 상태/);
});

function setup(planLines, eol = '\n') {
  const root = mkdtempSync(join(tmpdir(), 'issues-test-'));
  const p = join(root, 'plan.md');
  writeFileSync(p, planLines.join(eol));
  return { root, p };
}

function cli(argv, f, root) {
  const out = [];
  const err = [];
  const code = main(['--root', root, ...argv], { runner: f.runner, out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join(''), err: err.join('') };
}

test('cli gate --from-plan creates issues for 남음 rows and fills the table', () => {
  const { root, p } = setup(PLAN, '\r\n');
  const f = fake();
  const r = cli(['gate', '--from-plan', p], f, root);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /M3-T9-S1\t#42/);
  const text = readFileSync(p, 'utf8');
  assert.match(text, /\| #42 \|\r\n/);
  assert.ok(!/[^\r]\n/.test(text));
  const create = f.calls.find((c) => c[1] === 'issue' && c[2] === 'create');
  assert.equal(create[create.indexOf('--title') + 1], '[HG M3-T9-S1] 실측 문서');
  assert.ok(create.includes('blocks:M4') && create.includes('stage:M3'));
  assert.equal(f.calls.filter((c) => c[1] === 'issue' && c[2] === 'create').length, 1);
  rmSync(root, { recursive: true, force: true });
});

test('cli single kind prints number; gh failure exits 1; bad args exit 2', () => {
  const { root } = setup(PLAN);
  const body = join(root, 'b.md');
  writeFileSync(body, '## 발견\n미확인');
  const args = ['bug', '--id', 'b1', '--title', '깨짐', '--body-file', body, '--fix-in', 'none'];
  const f = fake();
  const r = cli(args, f, root);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.trim(), '42');
  const bad = fake({ fail: (a) => a[1] === 'list' });
  const r2 = cli(args, bad, root);
  assert.equal(r2.code, 1);
  assert.match(r2.err, /issues 실패/);
  assert.equal(cli(['nope'], f, root).code, 2);
  assert.equal(cli(['gate', '--id', 'x'], f, root).code, 2);
  rmSync(root, { recursive: true, force: true });
});

test('ensureIssue gate syncs blocks labels with the table (removes stale ones)', () => {
  const { runner, calls } = fake({
    list: [
      {
        number: 7,
        state: 'OPEN',
        labels: [{ name: 'human-gate' }, { name: 'stage:M3' }, { name: 'blocks:M4' }, { name: 'blocks:M9' }],
        body: '<!-- harness-id: M3-T9-S1 -->\nx',
      },
    ],
  });
  assert.deepEqual(ensureIssue('gate', gate, runner), { number: 7, created: false });
  const edits = calls.filter((c) => c[1] === 'issue' && c[2] === 'edit');
  assert.deepEqual(edits, [
    ['gh', 'issue', 'edit', '7', '--add-label', 'blocks:M5-T2'],
    ['gh', 'issue', 'edit', '7', '--remove-label', 'blocks:M9'],
  ]);
  // 표에서 blocks를 모두 비우면 남은 blocks 라벨을 모두 뗀다.
  const f2 = fake({
    list: [
      {
        number: 7,
        state: 'OPEN',
        labels: ['human-gate', 'stage:M3', 'blocks:M4'],
        body: '<!-- harness-id: M3-T9-S1 -->',
      },
    ],
  });
  ensureIssue('gate', { ...gate, blocks: [] }, f2.runner);
  assert.deepEqual(
    f2.calls.filter((c) => c[2] === 'edit'),
    [['gh', 'issue', 'edit', '7', '--remove-label', 'blocks:M4']],
  );
});

test('ensureIssue followup keeps extra labels (no removal outside gate)', () => {
  const { runner, calls } = fake({
    list: [
      {
        number: 5,
        state: 'OPEN',
        labels: ['follow-up', 'fix-in:M4', 'found-in:M3', 'blocks:M4'],
        body: '<!-- harness-id: f1 -->',
      },
    ],
  });
  ensureIssue('followup', { id: 'f1', title: 't', fixIn: 'M4', foundIn: 'M3', body: 'x' }, runner);
  assert.ok(!calls.some((c) => c.includes('--remove-label')));
});

test('cli gate --from-plan skips 완료 rows even when their issue is closed', () => {
  const plan = PLAN.map((l) => (l.startsWith('| M3-T2 ') ? '| M3-T2 | M3 | 완료 | M4 | 문서 | #3 |' : l));
  const { root, p } = setup(plan);
  const f = fake({ list: [{ number: 3, state: 'CLOSED', labels: [], body: '<!-- harness-id: M3-T2 -->' }] });
  const r = cli(['gate', '--from-plan', p], f, root);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, 'M3-T9-S1\t#42\n');
  assert.match(readFileSync(p, 'utf8'), /\| M3-T2 \| M3 \| 완료 \| M4 \| 문서 \| #3 \|/);
  rmSync(root, { recursive: true, force: true });
});

test('ensureIssue keeps blocks labels of a release-deferred gate issue (#80)', () => {
  const { runner, calls } = fake({
    list: [
      {
        number: 7,
        state: 'OPEN',
        labels: [{ name: 'human-gate' }, { name: 'stage:M3' }, { name: '출시 전' }, { name: 'blocks:M5-T12' }],
        body: '<!-- harness-id: M3-T9-S1 -->\nx',
      },
    ],
  });
  assert.deepEqual(ensureIssue('gate', gate, runner), { number: 7, created: false });
  const edits = calls.filter((c) => c[1] === 'issue' && c[2] === 'edit');
  assert.deepEqual(edits, []);
});

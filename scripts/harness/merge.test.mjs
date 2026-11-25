import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedPaths, DENY, HARNESS_DENY_IDS, judge, main, pathProblem, preflight, specialModes } from './merge.mjs';

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const DIFF = `git -c core.quotePath=false diff --raw -M origin/main...${SHA}`;
// `git diff --raw` 한 줄
const raw = (status, paths, modes = ['100644', '100644']) =>
  `:${modes[0]} ${modes[1]} 1234567 89abcde ${status}\t${paths.join('\t')}\n`;

const body = (human = '없음', security = '- 위험 없음') =>
  [
    '## 요약',
    '코드',
    '',
    '## 끝낸 Task',
    'M3-T1',
    '',
    '## 보안',
    security,
    '',
    '## 사람 확인 필요',
    human,
    '',
    '## 이슈',
    '없음',
  ].join('\r\n');

const pr = (over = {}) => ({
  number: 7,
  state: 'OPEN',
  baseRefName: 'main',
  isDraft: false,
  isCrossRepository: false,
  headRefOid: SHA,
  mergeStateStatus: 'CLEAN',
  statusCheckRollup: [
    { __typename: 'CheckRun', name: 'verify', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'SKIPPED' },
    { __typename: 'StatusContext', context: 'ci/x', state: 'SUCCESS' },
  ],
  labels: [{ name: 'stage:M3' }],
  body: body(),
  comments: [{ body: `조정자 판정(통과, ${SHA}, 2026-11-25)\n메모`, createdAt: '2026-11-25T01:00:00Z' }],
  ...over,
});

const CODE = { paths: ['src/features/a.ts'], humanApproved: false };

// --- pathProblem ---

test('pathProblem flags non-canonical paths', () => {
  for (const p of [
    '',
    'a/../b',
    'a/./b',
    'a//b',
    'a\\b',
    'docs/x.md.',
    'docs/x.md ',
    'docs/ x.md',
    'docs/PROGRA~1/x',
    'C:/x',
    '/x',
    '~/x',
    'a\tb',
    'a\u0001b',
    'a/',
  ]) {
    assert.ok(pathProblem(p), `사유가 있어야 함: ${JSON.stringify(p)}`);
  }
  assert.equal(pathProblem('src/a.ts'), null);
  assert.equal(pathProblem('docs/한글 파일.md'), null);
});

// --- DENY ---

const denied = (p) => DENY.filter((d) => d.re.test(p.toLowerCase()));

test('deny matches case variants', () => {
  for (const p of [
    'Claude.md',
    '.Claude/settings.json',
    'docs/specs/02-groups/REQUIREMENTS.md',
    'scripts/Harness/merge.mjs',
    '.github/workflows/ci.yml',
    'src/CLAUDE.local.md',
    'AGENTS.md',
    'docs/design-docs/Core-Beliefs.md',
    'docs/product/PRD.md',
    'docs/SECURITY.md',
    'docs/QUALITY.md',
    'docs/superpowers/specs/2026-11-25-x-design.md',
  ]) {
    assert.ok(denied(p).length > 0, `거부해야 함: ${p}`);
  }
  for (const p of ['src/a.ts', 'docs/specs/02-groups/design.md', 'docs/superpowers/plans/m3.md', 'scripts/other.mjs']) {
    assert.equal(denied(p).length, 0, `허용해야 함: ${p}`);
  }
});

test('HARNESS_DENY_IDS covers harness paths only', () => {
  const harness = (p) => denied(p).some((d) => HARNESS_DENY_IDS.has(d.id));
  for (const p of ['scripts/harness/x.mjs', '.claude/settings.json', '.github/x.yml', 'CLAUDE.md', 'AGENTS.md']) {
    assert.ok(harness(p), p);
  }
  for (const p of ['docs/specs/02-groups/requirements.md', 'docs/SECURITY.md', 'docs/superpowers/specs/x.md']) {
    assert.ok(!harness(p), p);
  }
});

test('deny catches folder entries, nested agent files and .mcp.json as harness', () => {
  const harness = (p) => denied(p).some((d) => HARNESS_DENY_IDS.has(d.id));
  for (const p of [
    '.github',
    '.claude',
    'scripts/harness',
    'src/.claude',
    'src/.Claude/settings.json',
    'src/AGENTS.md',
    'app/nested/CLAUDE.md',
    '.mcp.json',
    'AGENTS.override.md',
    'src/agents.override.md',
    '.codex',
    '.codex/config.toml',
  ]) {
    assert.ok(harness(p), `하네스로 거부해야 함: ${p}`);
  }
  for (const p of ['scripts/harness-other/x.mjs', '.githubx', 'src/agents.mdx', 'src/.mcp.json']) {
    assert.equal(denied(p).length, 0, `허용해야 함: ${p}`);
  }
});

test('deny catches quality gate config files as non-harness', () => {
  const harness = (p) => denied(p).some((d) => HARNESS_DENY_IDS.has(d.id));
  for (const p of [
    'jest.config.js',
    'jest.db.config.js',
    'eslint.config.js',
    'eslint.config.mjs',
    'tsconfig.json',
    '.gitattributes',
    '.lintstagedrc',
    '.lintstagedrc.json',
    '.prettierrc',
    '.prettierrc.json',
    'babel.config.js',
    '.prettierignore',
    '.eslintignore',
  ]) {
    assert.ok(denied(p).length > 0, `거부해야 함: ${p}`);
    assert.ok(!harness(p), `하네스가 아님: ${p}`);
  }
  for (const p of ['package.json', 'src/tsconfig.helper.ts', 'src/jest.config.js.md']) {
    assert.equal(denied(p).length, 0, `허용해야 함: ${p}`);
  }
});

test('human-approved allows quality config change', () => {
  const approved = pr({ comments: [...pr().comments, { body: `사람 승인(${SHA})` }] });
  assert.equal(judge(approved, { paths: ['tsconfig.json'], humanApproved: false }).ok, false);
  assert.equal(judge(approved, { paths: ['tsconfig.json'], humanApproved: true }).ok, true);
  assert.equal(judge(approved, { paths: ['.mcp.json'], humanApproved: true }).ok, false);
});

// --- changedPaths ---

test('changedPaths includes rename sources', () => {
  assert.deepEqual(changedPaths('R100\tscripts/harness/merge.mjs\tsrc/x.mjs\n'), [
    'scripts/harness/merge.mjs',
    'src/x.mjs',
  ]);
});

test('changedPaths reads CRLF, copies and plain statuses', () => {
  const out = 'M\tsrc/a.ts\r\nA\tsrc/b.ts\r\nD\tsrc/c.ts\r\nC075\tCLAUDE.md\tsrc/d.md\r\n';
  assert.deepEqual(changedPaths(out), ['src/a.ts', 'src/b.ts', 'src/c.ts', 'CLAUDE.md', 'src/d.md']);
});

test('changedPaths throws on malformed lines', () => {
  assert.throws(() => changedPaths('garbage\n'));
  assert.throws(() => changedPaths('R100\tonly-one\n'));
  assert.throws(() => changedPaths('Q\tsrc/a.ts\n'));
  assert.throws(() => changedPaths(':100644 100644 abc M\tsrc/a.ts\n'));
});

test('changedPaths reads --raw output with renames', () => {
  const out = raw('R087', ['scripts/harness/merge.mjs', 'src/x.mjs']).replace('\n', '\r\n') + raw('M', ['src/a.ts']);
  assert.deepEqual(changedPaths(out), ['scripts/harness/merge.mjs', 'src/x.mjs', 'src/a.ts']);
});

test('specialModes flags symlinks and gitlinks on either side', () => {
  assert.deepEqual(specialModes(raw('M', ['src/a.ts'])), []);
  assert.equal(specialModes(raw('A', ['.github'], ['000000', '120000'])).length, 1);
  assert.equal(specialModes(raw('D', ['link'], ['120000', '000000'])).length, 1);
  assert.equal(specialModes(raw('T', ['x'], ['100644', '120000'])).length, 1);
  assert.equal(specialModes(raw('A', ['vendor/sub'], ['000000', '160000'])).length, 1);
  assert.match(specialModes(raw('A', ['.github'], ['000000', '120000']))[0], /심볼릭 링크.*\.github/);
});

test('cli refuses symlink or gitlink in diff', () => {
  for (const modes of [
    ['000000', '120000'],
    ['000000', '160000'],
  ]) {
    const r = cli(['7'], { [DIFF]: { status: 0, stdout: raw('A', ['src/link'], modes) } });
    assert.equal(r.code, 1, modes.join());
    assert.deepEqual(r.merges, []);
  }
});

test('judge compares needs-human label case-insensitively', () => {
  assert.equal(judge(pr({ labels: [{ name: 'Needs-Human' }] }), CODE).ok, false);
});

test('judge treats backtick line with backtick info string as text, not fence', () => {
  // ```a`b 는 펜스가 아니므로 아래 제목이 절로 읽힌다
  const b = body().replace('## 사람 확인 필요', '```a`b\n## 사람 확인 필요');
  assert.equal(judge(pr({ body: b }), CODE).ok, true);
  // 정상 펜스 안의 제목은 무시
  const fenced = body().replace('## 사람 확인 필요\r\n없음', '```js\n## 사람 확인 필요\n없음\n```');
  assert.equal(judge(pr({ body: fenced }), CODE).ok, false);
});

// --- judge ---

test('judge passes clean code PR', () => {
  assert.deepEqual(judge(pr(), CODE), { ok: true, reasons: [] });
});

test('judge refuses non-open, non-main, draft, fork PRs', () => {
  for (const over of [{ state: 'MERGED' }, { baseRefName: 'dev' }, { isDraft: true }, { isCrossRepository: true }]) {
    assert.equal(judge(pr(over), CODE).ok, false, JSON.stringify(over));
  }
  assert.match(judge(pr({ state: 'MERGED' }), CODE).reasons.join('\n'), /PR이 OPEN이 아님/);
});

test('judge refuses when checks query failed', () => {
  for (const rollup of [[], undefined, null, 'x']) {
    const r = judge(pr({ statusCheckRollup: rollup }), CODE);
    assert.equal(r.ok, false);
    assert.match(r.reasons.join('\n'), /CI/);
  }
});

test('judge refuses failing, pending or unknown checks', () => {
  for (const c of [
    { status: 'COMPLETED', conclusion: 'FAILURE' },
    { status: 'IN_PROGRESS', conclusion: '' },
    { status: 'QUEUED', conclusion: 'SUCCESS' },
    { state: 'PENDING' },
    { state: 'FAILURE' },
    {},
  ]) {
    assert.equal(judge(pr({ statusCheckRollup: [c] }), CODE).ok, false, JSON.stringify(c));
  }
  assert.equal(judge(pr({ statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'NEUTRAL' }] }), CODE).ok, true);
});

test('judge refuses merge state other than CLEAN', () => {
  for (const s of ['UNKNOWN', 'BLOCKED', 'BEHIND', 'DIRTY', 'UNSTABLE', undefined]) {
    assert.equal(judge(pr({ mergeStateStatus: s }), CODE).ok, false, String(s));
  }
});

test('judge refuses stale verdict sha', () => {
  const stale = [{ body: `조정자 판정(통과, ${OLD}, 2026-11-25)`, createdAt: '2026-11-25T01:00:00Z' }];
  assert.equal(judge(pr({ comments: stale }), CODE).ok, false);
  assert.equal(judge(pr({ comments: [] }), CODE).ok, false);
  // 마지막 판정이 기준: 옛 sha가 나중에 달리면 거부
  const later = [
    { body: `조정자 판정(통과, ${SHA}, 2026-11-25)`, createdAt: '2026-11-25T01:00:00Z' },
    { body: `조정자 판정(통과, ${OLD}, 2026-11-25)`, createdAt: '2026-11-25T02:00:00Z' },
  ];
  assert.equal(judge(pr({ comments: later }), CODE).ok, false);
  // createdAt 순서로 마지막을 정한다(배열 순서와 다를 때)
  assert.equal(
    judge(
      pr({
        comments: [later[1], later[0]].map((c, i) => ({ ...c, createdAt: i ? '2026-11-25T03:00:00Z' : c.createdAt })),
      }),
      CODE,
    ).ok,
    true,
  );
  // 첫 줄이 아니면 판정으로 보지 않는다
  assert.equal(judge(pr({ comments: [{ body: `인용\n조정자 판정(통과, ${SHA}, 2026-11-25)` }] }), CODE).ok, false);
});

test('judge refuses needs-human label', () => {
  const r = judge(pr({ labels: [{ name: 'needs-human' }] }), CODE);
  assert.equal(r.ok, false);
  assert.match(r.reasons.join('\n'), /needs-human/);
});

test('judge requires 사람 확인 필요 to be exactly 없음', () => {
  assert.equal(judge(pr({ body: body('  \r\n없음  \r\n\r\n') }), CODE).ok, true);
  for (const h of ['없음 아님', '- 배지 정책 결정', '', '없음\n추가', '**없음**', '`없음`', '없음.']) {
    assert.equal(judge(pr({ body: body(h) }), CODE).ok, false, JSON.stringify(h));
  }
  assert.equal(judge(pr({ body: '## 요약\n코드\n## 보안\n- x\n' }), CODE).ok, false);
  // 펜스 안의 제목은 절로 보지 않는다
  const fenced = ['## 보안', '- x', '', '```', '## 사람 확인 필요', '없음', '```'].join('\n');
  assert.equal(judge(pr({ body: fenced }), CODE).ok, false);
  // 같은 절이 두 번이면 거부
  assert.equal(judge(pr({ body: body() + '\n## 사람 확인 필요\n결정 필요\n' }), CODE).ok, false);
});

test('judge refuses 미룸', () => {
  const r = judge(pr({ body: body('없음', '| 위험 | 미룸: 다음 단계 #3 |') }), CODE);
  assert.equal(r.ok, false);
  assert.match(r.reasons.join('\n'), /미룸/);
  assert.equal(judge(pr({ body: '## 사람 확인 필요\n없음\n' }), CODE).ok, false, '보안 절이 없으면 거부');
});

test('judge refuses requirements path', () => {
  const r = judge(pr(), { paths: ['src/a.ts', 'docs/specs/02-groups/requirements.md'], humanApproved: false });
  assert.equal(r.ok, false);
  assert.match(r.reasons.join('\n'), /requirements\.md/);
});

test('judge refuses non-canonical and empty paths', () => {
  assert.equal(judge(pr(), { paths: ['scripts/harness/./merge.mjs'], humanApproved: false }).ok, false);
  assert.equal(judge(pr(), { paths: ['.claude\\settings.json'], humanApproved: false }).ok, false);
  assert.equal(judge(pr(), { paths: [], humanApproved: false }).ok, false);
});

test('human-approved allows requirements but not harness path', () => {
  const approval = { body: `사람 승인(${SHA})`, createdAt: '2026-11-25T05:00:00Z' };
  const base = pr({
    labels: [{ name: 'needs-human' }],
    body: body('- 배지 정책', '| 위험 | 미룸: 사유 #3 |'),
    comments: [...pr().comments, approval],
  });
  const req = { paths: ['docs/specs/02-groups/requirements.md', 'docs/SECURITY.md'], humanApproved: true };
  assert.deepEqual(judge(base, req), { ok: true, reasons: [] });
  assert.equal(judge(base, { paths: ['scripts/harness/merge.mjs'], humanApproved: true }).ok, false);
  assert.equal(judge(base, { paths: ['CLAUDE.md'], humanApproved: true }).ok, false);
  // 사람 승인 sha가 head와 다르면 거부
  const stale = { ...base, comments: [...pr().comments, { body: `사람 승인(${OLD})` }] };
  assert.equal(judge(stale, req).ok, false);
  // 조정자 판정은 여전히 필요
  assert.equal(judge({ ...base, comments: [approval] }, req).ok, false);
  // CI는 여전히 필요
  assert.equal(judge({ ...base, statusCheckRollup: [] }, req).ok, false);
});

// --- preflight ---

const ROOT = 'C:/repo/booting';

function fakeRunner(over = {}) {
  const calls = [];
  const table = {
    'git rev-parse --show-toplevel': { status: 0, stdout: `${ROOT}\n` },
    'git worktree list --porcelain': {
      status: 0,
      stdout: `worktree ${ROOT}\nHEAD ${SHA}\nbranch refs/heads/main\n\nworktree C:/repo/wt\nHEAD ${OLD}\n`,
    },
    'git rev-parse --show-prefix': { status: 0, stdout: '\n' },
    'git branch --show-current': { status: 0, stdout: 'main\n' },
    'git fetch origin': { status: 0, stdout: '' },
    'git rev-parse HEAD': { status: 0, stdout: `${SHA}\n` },
    'git rev-parse origin/main': { status: 0, stdout: `${SHA}\n` },
    'git status --porcelain -- :/scripts/harness': { status: 0, stdout: '' },
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments':
      { status: 0, stdout: JSON.stringify(pr()) },
    'git fetch origin pull/7/head': { status: 0, stdout: '' },
    [DIFF]: { status: 0, stdout: raw('M', ['src/a.ts']) },
    [`gh pr merge 7 --merge --match-head-commit ${SHA}`]: { status: 0, stdout: 'merged\n' },
    ...over,
  };
  const runner = (cmd, args) => {
    const key = [cmd, ...args].join(' ');
    calls.push(key);
    let r = table[key];
    if (typeof r === 'function') r = r();
    return { stdout: '', stderr: '', ...(r ?? { status: 1, stderr: `가짜 runner에 없음: ${key}` }) };
  };
  return { runner, calls };
}

test('preflight passes on root main checkout', () => {
  assert.deepEqual(preflight(fakeRunner().runner), []);
});

test('preflight refuses worktree session', () => {
  const f = fakeRunner({ 'git rev-parse --show-toplevel': { status: 0, stdout: 'C:/repo/wt\n' } });
  const r = preflight(f.runner);
  assert.ok(r.length > 0);
  assert.match(r.join('\n'), /저장소 루트/);
});

test('preflight refuses other branch, stale main, dirty harness, failed queries', () => {
  const cases = [
    { 'git branch --show-current': { status: 0, stdout: 'harness/x\n' } },
    { 'git rev-parse origin/main': { status: 0, stdout: `${OLD}\n` } },
    { 'git status --porcelain -- :/scripts/harness': { status: 0, stdout: ' M scripts/harness/merge.mjs\n' } },
    { 'git fetch origin': { status: 1, stderr: 'network' } },
    { 'git worktree list --porcelain': { status: 1, stderr: 'x' } },
    { 'git status --porcelain -- :/scripts/harness': { status: 128, stderr: 'x' } },
  ];
  for (const c of cases) assert.ok(preflight(fakeRunner(c).runner).length > 0, JSON.stringify(c));
});

test('preflight refuses run from subfolder and checks harness from root', () => {
  const f = fakeRunner({ 'git rev-parse --show-prefix': { status: 0, stdout: 'src/\n' } });
  assert.match(preflight(f.runner).join('\n'), /하위 폴더/);
  assert.ok(preflight(fakeRunner({ 'git rev-parse --show-prefix': { status: 1, stderr: 'x' } }).runner).length > 0);
  const calls = fakeRunner();
  preflight(calls.runner);
  assert.ok(calls.calls.includes('git status --porcelain -- :/scripts/harness'));
  assert.ok(!calls.calls.includes('git status --porcelain -- scripts/harness'));
});

test('preflight compares paths ignoring slash style and case', () => {
  const f = fakeRunner({ 'git rev-parse --show-toplevel': { status: 0, stdout: 'c:\\repo\\booting\\\r\n' } });
  assert.deepEqual(preflight(f.runner), []);
});

// --- CLI ---

function cli(argv, over = {}) {
  const f = fakeRunner(over);
  const out = [];
  const err = [];
  const sleeps = [];
  const code = main(argv, {
    runner: f.runner,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    sleep: (ms) => sleeps.push(ms),
  });
  const merges = f.calls.filter((c) => c.startsWith('gh pr merge'));
  return { code, out: out.join(''), err: err.join(''), calls: f.calls, merges, sleeps };
}

test('cli merges passing PR exactly once with head sha', () => {
  const r = cli(['7']);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.merges, [`gh pr merge 7 --merge --match-head-commit ${SHA}`]);
});

test('cli does not merge when preflight fails', () => {
  const r = cli(['7'], { 'git rev-parse --show-toplevel': { status: 0, stdout: 'C:/repo/wt\n' } });
  assert.equal(r.code, 1);
  assert.deepEqual(r.merges, []);
  assert.ok(!r.calls.some((c) => c.startsWith('gh pr view')), 'preflight 실패면 PR 조회도 안 함');
  assert.match(r.err, /저장소 루트/);
});

test('cli does not merge when judge fails', () => {
  const r = cli(['7'], {
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments':
      { status: 0, stdout: JSON.stringify(pr({ labels: [{ name: 'needs-human' }] })) },
  });
  assert.equal(r.code, 1);
  assert.deepEqual(r.merges, []);
  assert.match(r.err, /needs-human/);
});

test('cli refuses rename out of harness path', () => {
  const r = cli(['7'], {
    [DIFF]: {
      status: 0,
      stdout: raw('R100', ['scripts/harness/merge.mjs', 'src/x.mjs']),
    },
  });
  assert.equal(r.code, 1);
  assert.deepEqual(r.merges, []);
  assert.match(r.err, /scripts\/harness\/merge\.mjs/);
});

test('cli refuses on failed or empty lookups', () => {
  const view =
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments';
  const diff = DIFF;
  for (const over of [
    { [view]: { status: 1, stderr: 'auth' } },
    { [view]: { status: 0, stdout: '' } },
    { [view]: { status: 0, stdout: '{bad' } },
    { [view]: { status: 0, stdout: JSON.stringify(pr({ number: 8 })) } },
    { [view]: { status: 0, stdout: JSON.stringify(pr({ headRefOid: 'zz' })) } },
    { 'git fetch origin pull/7/head': { status: 1, stderr: 'x' } },
    { [diff]: { status: 128, stderr: 'bad object' } },
    { [diff]: { status: 0, stdout: '\r\n' } },
    { [diff]: { status: 0, stdout: 'garbage\n' } },
    // CLI는 --raw 형식만 받는다(name-status 줄은 모드를 알 수 없어 거부)
    { [diff]: { status: 0, stdout: 'M\tsrc/a.ts\n' } },
    { [diff]: { status: 0, stdout: raw('M', ['src/a.ts']) + 'M\tsrc/b.ts\n' } },
  ]) {
    const r = cli(['7'], over);
    assert.equal(r.code, 1, JSON.stringify(over));
    assert.deepEqual(r.merges, []);
  }
});

test('cli reports failure when merge command fails', () => {
  const r = cli(['7'], { [`gh pr merge 7 --merge --match-head-commit ${SHA}`]: { status: 1, stderr: 'head changed' } });
  assert.equal(r.code, 1);
  assert.equal(r.merges.length, 1);
});

test('cli dry-run judges without merging', () => {
  const ok = cli(['7', '--dry-run']);
  assert.equal(ok.code, 0, ok.err);
  assert.deepEqual(ok.merges, []);
  const bad = cli(['7', '--dry-run'], {
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments':
      { status: 0, stdout: JSON.stringify(pr({ state: 'MERGED' })) },
  });
  assert.equal(bad.code, 1);
  assert.match(bad.err, /PR이 OPEN이 아님/);
});

test('cli re-queries UNKNOWN merge state 3 times 3s apart', () => {
  const view =
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments';
  let n = 0;
  const seq = ['UNKNOWN', 'UNKNOWN', 'CLEAN'];
  const r = cli(['7'], { [view]: () => ({ status: 0, stdout: JSON.stringify(pr({ mergeStateStatus: seq[n++] })) }) });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.sleeps, [3000, 3000]);
  assert.equal(r.merges.length, 1);

  const always = cli(['7'], { [view]: { status: 0, stdout: JSON.stringify(pr({ mergeStateStatus: 'UNKNOWN' })) } });
  assert.equal(always.code, 1);
  assert.deepEqual(always.sleeps, [3000, 3000, 3000]);
  assert.deepEqual(always.merges, []);
});

test('cli refuses when head changes during re-query', () => {
  const view =
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments';
  let n = 0;
  const r = cli(['7'], {
    [view]: () => ({
      status: 0,
      stdout: JSON.stringify(n++ === 0 ? pr({ mergeStateStatus: 'UNKNOWN' }) : pr({ headRefOid: OLD })),
    }),
  });
  assert.equal(r.code, 1);
  assert.deepEqual(r.merges, []);
});

test('cli human-approved flag allows requirements change', () => {
  const view =
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments';
  const approved = pr({ body: body('- 정책 결정'), comments: [...pr().comments, { body: `사람 승인(${SHA})` }] });
  const over = {
    [view]: { status: 0, stdout: JSON.stringify(approved) },
    [DIFF]: {
      status: 0,
      stdout: raw('M', ['docs/specs/02-groups/requirements.md']),
    },
  };
  assert.equal(cli(['7'], over).code, 1);
  const r = cli(['7', '--human-approved'], over);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.merges.length, 1);
});

// --- package.json 게이트 설정(scripts, lint-staged) ---

const PKG_BASE = {
  name: 'booting',
  scripts: { test: 'jest', verify: 'node scripts/harness/verify.mjs' },
  'lint-staged': { '*.ts': ['eslint --fix'] },
  dependencies: { expo: '1.0.0' },
};
const MB = 'b'.repeat(40);
const MERGE_BASE = `git merge-base origin/main ${SHA}`;
const SHOW_BASE = `git show ${MB}:package.json`;
const SHOW_HEAD = `git show ${SHA}:package.json`;

function pkgCli(head, { argv = ['7'], over = {}, approved = false } = {}) {
  const view =
    'gh pr view 7 --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments';
  const extra = approved
    ? {
        [view]: {
          status: 0,
          stdout: JSON.stringify(pr({ comments: [...pr().comments, { body: `사람 승인(${SHA})` }] })),
        },
      }
    : {};
  return cli(argv, {
    [DIFF]: { status: 0, stdout: raw('M', ['package.json']) },
    [MERGE_BASE]: {
      status: 0,
      stdout: `${MB}
`,
    },
    [SHOW_BASE]: { status: 0, stdout: JSON.stringify(PKG_BASE, null, 2) },
    [SHOW_HEAD]: { status: 0, stdout: JSON.stringify(head) },
    ...extra,
    ...over,
  });
}

test('package.json scripts change is refused as quality-config', () => {
  const r = pkgCli({ ...PKG_BASE, scripts: { ...PKG_BASE.scripts, test: 'echo ok' } });
  assert.equal(r.code, 1);
  assert.deepEqual(r.merges, []);
  assert.match(r.err, /품질 게이트 설정/);
});

test('package.json lint-staged change is refused', () => {
  const r = pkgCli({ ...PKG_BASE, 'lint-staged': {} });
  assert.equal(r.code, 1);
  assert.deepEqual(r.merges, []);
  const removed = { ...PKG_BASE };
  delete removed['lint-staged'];
  assert.equal(pkgCli(removed).code, 1, '키 삭제도 변경');
});

test('package.json dependencies-only change passes', () => {
  const r = pkgCli({ ...PKG_BASE, dependencies: { expo: '1.0.1' } });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.merges.length, 1);
  assert.ok(r.calls.includes(MERGE_BASE) && r.calls.includes(SHOW_BASE) && r.calls.includes(SHOW_HEAD));
  assert.ok(!r.calls.includes('git show origin/main:package.json'), 'origin/main 끝이 아니라 merge-base와 비교');
});

test('package.json is not read when not changed', () => {
  const r = cli(['7']);
  assert.ok(!r.calls.some((c) => c.startsWith('git show')));
});

test('package.json gate change allowed with human-approved', () => {
  const r = pkgCli({ ...PKG_BASE, scripts: {} }, { argv: ['7', '--human-approved'], approved: true });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.merges.length, 1);
});

test('package.json lookup or parse failure is refused', () => {
  const head = { ...PKG_BASE, dependencies: { expo: '1.0.1' } };
  for (const over of [
    { [MERGE_BASE]: { status: 1, stderr: 'x' } },
    { [MERGE_BASE]: { status: 0, stdout: '' } },
    { [SHOW_BASE]: { status: 128, stderr: 'x' } },
    { [SHOW_HEAD]: { status: 128, stderr: 'x' } },
    { [SHOW_HEAD]: { status: 0, stdout: '{bad' } },
    { [SHOW_HEAD]: { status: 0, stdout: '' } },
    { [SHOW_HEAD]: { status: 0, stdout: '[]' } },
  ]) {
    const r = pkgCli(head, { over });
    assert.equal(r.code, 1, JSON.stringify(over));
    assert.deepEqual(r.merges, []);
  }
});

test('cli rejects bad arguments without calling anything', () => {
  for (const argv of [[], ['abc'], ['7', '--force'], ['7', '8'], ['0']]) {
    const r = cli(argv);
    assert.equal(r.code, 2, JSON.stringify(argv));
    assert.deepEqual(r.calls, []);
  }
});

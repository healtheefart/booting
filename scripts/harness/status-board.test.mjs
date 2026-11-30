import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, main, render } from './status-board.mjs';

const base = () => ({
  plans: [],
  prs: [],
  issues: [],
  run: { id: 'run_1' },
  tasks: [],
  workers: [],
  inbox: [],
  terminals: [],
});
const issue = (number, labels, title = `이슈 ${number}`, body = '') => ({
  number,
  title,
  state: 'OPEN',
  labels: labels.map((name) => ({ name })),
  body,
});
const mail = (id, body, extra = {}) => ({
  id,
  type: 'worker_done',
  subject: 'x',
  body,
  read: 0,
  payload: '{"dispatchId":"ctx_9"}',
  ...extra,
});

test('render shows 조회 실패 line', () => {
  const d = { ...base(), issues: new Error('gh 조회 실패: issue list: 인증 필요\n둘째 줄') };
  const out = render(d, { ids: false });
  assert.match(out, /\[미룬 결정\] \(조회 실패: 이슈: gh 조회 실패: issue list: 인증 필요\)/);
  assert.match(out, /\[후속·버그\] \(조회 실패:/);
  assert.doesNotMatch(out, /둘째 줄/);
  assert.match(out, /\[작업자\] 없음/);
});

test('render lists 답 필요 tabs under 내가 할 일', () => {
  const d = {
    ...base(),
    terminals: [{ title: '답 필요: 결정: M3-care-q1' }, { title: 'M3: 챙겨주기' }],
    prs: [{ number: 13, labels: [{ name: 'needs-human' }], comments: [] }],
  };
  const line = render(d)
    .split('\n')
    .find((l) => l.startsWith('[내가 할 일]'));
  assert.match(line, /탭 "답 필요: 결정: M3-care-q1"/);
  assert.doesNotMatch(line, /챙겨주기/);
  assert.match(line, /PR 확인 #13/);
});

test('render flags deferred decision without issue', () => {
  const d = {
    ...base(),
    inbox: [mail('msg_a', '결정: M2-badge\n답: 나중에'), mail('msg_b', '결정: M2-other\n답: 나중에')],
    issues: [issue(25, ['decision-deferred'], '배지', '<!-- harness-id: M2-other -->\n\n본문')],
  };
  const line = render(d)
    .split('\n')
    .find((l) => l.startsWith('[조정자가 할 일]'));
  assert.match(line, /이슈 없는 미룬 결정 1건\(M2-badge\)/);
  assert.doesNotMatch(line, /M2-other/);
});

test('render skips deferred decision covered by same-id human-gate issue, open or closed (#147)', () => {
  const d = {
    ...base(),
    inbox: [
      mail('msg_a', '결정: M3-T8-S3\n답: 나중에'),
      mail('msg_b', '결정: M3-gate-open\n답: 나중에'),
      mail('msg_c', '결정: M3-plain\n답: 나중에'),
    ],
    issues: [
      { ...issue(46, ['human-gate'], '실기기 확인', '<!-- harness-id: M3-T8-S3 -->'), state: 'CLOSED' },
      issue(47, ['human-gate'], '로그인', '<!-- harness-id: M3-gate-open -->'),
      issue(48, ['follow-up'], '후속', '<!-- harness-id: M3-plain -->'),
    ],
  };
  const line = render(d)
    .split('\n')
    .find((l) => l.startsWith('[조정자가 할 일]'));
  assert.match(line, /이슈 없는 미룬 결정 1건\(M3-plain\)/);
  assert.doesNotMatch(line, /M3-T8-S3|M3-gate-open/);
});

test('render with ids adds message ids', () => {
  const d = {
    ...base(),
    inbox: [mail('msg_a', '결정: M2-badge\n답: 나중에')],
    tasks: [{ id: 'task_1', status: 'dispatched', title: 'M3: 챙겨주기' }],
    workers: [{ taskId: 'task_1', dispatchId: 'ctx_7' }],
  };
  const plain = render(d, { ids: false });
  assert.doesNotMatch(plain, /msg_a|ctx_7/);
  const withIds = render(d, { ids: true });
  assert.match(withIds, /msg_a worker_done/);
  assert.match(withIds, /message_id msg_a, dispatch ctx_9/);
  assert.match(withIds, /M3: 챙겨주기 \(dispatch ctx_7\)/);
});

test('render truncates long lists with 외 N건', () => {
  const d = {
    ...base(),
    inbox: Array.from({ length: 10 }, (_, i) => mail(`msg_${i}`, '일반')),
    issues: Array.from({ length: 6 }, (_, i) => issue(30 + i, ['human-gate'])),
  };
  const out = render(d);
  assert.match(out, /처리 안 한 메일 10건\(.* 외 7건\)/);
  assert.match(out, /게이트 6건\(.* 외 3건\)/);
  assert.ok(out.split('\n').length <= 41);
});

test('render says no Run without treating it as failure', () => {
  const out = render({ ...base(), run: { id: null }, tasks: null, workers: null, inbox: null });
  assert.match(out, /\[작업자\] \(진행 중인 Run 없음\)/);
  assert.doesNotMatch(out, /조회 실패/);
});

test('render ignores read messages and counts unjudged PRs', () => {
  const sha = 'a'.repeat(40);
  const d = {
    ...base(),
    inbox: [mail('msg_a', '일반', { read: 1 })],
    prs: [
      { number: 1, headRefOid: sha, comments: [{ body: `조정자 판정(통과, ${sha}, 2026-11-25)\n요약` }] },
      { number: 2, headRefOid: 'b'.repeat(40), comments: [{ body: `조정자 판정(통과, ${sha}, 2026-11-25)` }] },
    ],
  };
  const line = render(d)
    .split('\n')
    .find((l) => l.startsWith('[조정자가 할 일]'));
  assert.match(line, /처리 안 한 메일 0건/);
  assert.match(line, /판정 안 한 PR 1건\(#2\)/);
});

test('collect marks only the failing source as failed', () => {
  const root = mkdtempSync(join(tmpdir(), 'board-'));
  try {
    const ok = (result) => ({ status: 0, stdout: JSON.stringify({ ok: true, result }), stderr: '' });
    const runner = (cmd, args) => {
      if (cmd === 'gh' && args[0] === 'pr') return { status: 0, stdout: '[]', stderr: '' };
      if (cmd === 'gh') return { status: 1, stdout: '', stderr: 'auth 필요' };
      const key = args.slice(0, 2).join(' ');
      if (key === 'terminal list') return ok({ terminals: [{ title: '답 필요: 결정: X' }] });
      if (key === 'orchestration run-current') return ok({ runId: 'run_1' });
      if (key === 'orchestration task-list') return ok({ tasks: [{ id: 't', status: 'dispatched', title: 'M1: a' }] });
      if (key === 'orchestration worker-list') return ok({ workers: [{ taskId: 't', dispatchId: 'ctx_1' }] });
      if (key === 'orchestration inbox') return ok({ messages: [] });
      return { status: 1, stdout: '', stderr: '모름' };
    };
    const d = collect(runner, { root });
    assert.ok(d.issues instanceof Error);
    assert.deepEqual(d.prs, []);
    assert.equal(d.terminals.length, 1);
    assert.equal(d.tasks[0].title, 'M1: a');
    assert.equal(d.run.id, 'run_1');
    const out = render(d, { ids: true });
    assert.match(out, /\[미룬 결정\] \(조회 실패: 이슈:/);
    assert.match(out, /M1: a \(dispatch ctx_1\)/);
    assert.match(out, /탭 "답 필요: 결정: X"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('main rejects unknown args', () => {
  let err = '';
  assert.equal(main(['--x'], { err: (s) => (err += s) }), 2);
  assert.match(err, /알 수 없는 인자/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

// 템플릿마다 조정자가 채우는 자리. 목록에 없는 자리가 있거나 목록의 자리가 빠지면 실패한다.
const TEMPLATES = {
  'scripts/harness/worker-spec.md': ['STAGE', 'PLAN_FILE', 'BRANCH', 'TASKS', 'DEPENDS', 'PARALLEL'],
  'scripts/harness/decision-spec.md': [
    'ID',
    'KIND',
    'SOURCE_DISPATCH',
    'MESSAGE_ID',
    'PLAN_FILE',
    'QUESTION',
    'WORKER_TAB',
    'WORKER_WORKSPACE',
    'RELATED',
  ],
  'scripts/harness/bug-spec.md': ['REPORT'],
  'scripts/harness/fix-spec.md': ['ISSUE', 'BRANCH', 'SUMMARY'],
};

const placeholders = (text) => [...new Set([...text.matchAll(/\{\{([^}]*)\}\}/g)].map((m) => m[1]))].sort();

test('each spec template has only known placeholders', () => {
  for (const [file, allowed] of Object.entries(TEMPLATES)) {
    assert.deepEqual(placeholders(read(file)), [...allowed].sort(), file);
  }
});

test('worker-spec contains worker_done and decision formats', () => {
  const t = read('scripts/harness/worker-spec.md');
  for (const line of [
    'PR: ',
    'verify: ',
    '보안: ',
    '미완료: ',
    '이슈: ',
    '결정: ',
    '질문: ',
    '선택지:',
    '권장: ',
    '안 정하면: ',
    '게이트: ',
    '할 일: ',
  ]) {
    assert.match(t, new RegExp(`^\\s*${line}`, 'm'), `줄 없음: ${line}`);
  }
});

test('decision-spec puts report link first', () => {
  const t = read('scripts/harness/decision-spec.md');
  const m = t.match(/^## 첫 화면[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
  assert.ok(m, '## 첫 화면 절 없음');
  const first = m[1];
  const link = first.indexOf('보고서 링크');
  const why = first.indexOf('이걸 왜 묻나');
  assert.ok(link >= 0, '보고서 링크 없음');
  assert.ok(why >= 0, '이걸 왜 묻나 없음');
  assert.ok(link < why, '보고서 링크가 이걸 왜 묻나보다 뒤에 있음');
  for (const line of ['결정: ', '답: ', '원 질문: ', '근거: ', '후속: ']) {
    assert.match(t, new RegExp(`^\\s*${line}`, 'm'), `worker_done 줄 없음: ${line}`);
  }
});

test('bug-spec and fix-spec contain report formats', () => {
  const bug = read('scripts/harness/bug-spec.md');
  for (const line of ['버그: ', '판정: ', '이슈: ', '증상: ', '원인: ', '수정 PR: ', '사람 결정 필요: ']) {
    assert.match(bug, new RegExp(`^\\s*${line}`, 'm'), `bug-spec 줄 없음: ${line}`);
  }
  const fix = read('scripts/harness/fix-spec.md');
  for (const line of ['PR: ', 'verify: ', '보안: ', '이슈: ']) {
    assert.match(fix, new RegExp(`^\\s*${line}`, 'm'), `fix-spec 줄 없음: ${line}`);
  }
  assert.match(fix, /Closes #\{\{ISSUE\}\}/);
});

const frontmatter = (text) => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, 'frontmatter 없음');
  return m[1];
};

test('main skill is user-invoked only', () => {
  assert.match(frontmatter(read('.claude/skills/main-session/SKILL.md')), /^disable-model-invocation: true$/m);
});

test('new skills have name and description', () => {
  for (const name of ['main-session', 'followup', 'bug-triage', 'console-ops']) {
    const fm = frontmatter(read(`.claude/skills/${name}/SKILL.md`));
    assert.match(fm, new RegExp(`^name: ${name}$`, 'm'), name);
    assert.match(fm, /^description: \S/m, name);
  }
});

test('main skill uses exact worker-start commands', () => {
  const t = read('.claude/skills/main-session/SKILL.md');
  assert.ok(
    t.includes(
      '--task-title "M<N>-T<k>: <주제>" --worktree new-child --name m<N>-t<k>-<slug> --base-branch main --agent claude',
    ),
    '작업자 worker-start 명령 없음(Task 단위 이름)',
  );
  assert.ok(!t.includes('--name m<N>-<slug>'), '옛 단계 단위 작업자 이름이 남음');
  assert.ok(t.includes('`m<N>/t<k>-<slug>`'), 'Task 단위 브랜치 이름 없음');
  assert.ok(
    t.includes('--task-title "결정: <ID>" --worktree new-child --name decision-<id> --base-branch main --keep-open'),
    '결정 세션 명령 없음',
  );
  assert.ok(!t.includes('--worktree current'), '결정 세션이 조정자 worktree를 같이 씀');
  assert.ok(t.includes('orca terminal rename --terminal'), 'rename 명령 없음');
});

test('main skill checks worker permission mode and classifies merge refusals', () => {
  const t = read('.claude/skills/main-session/SKILL.md');
  assert.ok(t.includes('bypassPermissions'), '작업자 권한 모드 확인 없음');
  assert.ok(t.includes('종료 4(재시도)'), 'coordinator-check 종료 4 처리 없음');
  for (const s of ['`DIRTY`', '`BEHIND`', 'main을 반영해 다시 push', '다음 깨어날 때 다시']) {
    assert.ok(t.includes(s), `merge 거부 분류 없음: ${s}`);
  }
  const adr = read('docs/design-docs/decisions/ADR-0020-autonomous-harness.md');
  assert.ok(adr.includes('bypassPermissions'), 'ADR 빈틈에 권한 모드 없음');
  assert.ok(adr.includes('동시 작업자 상한에 포함'), 'ADR에 결정·버그 세션 상한 없음');
  assert.ok(adr.includes('--worktree new-child --keep-open'), 'ADR에 결정 세션 worktree 차이 없음');
});

test('plan-security allows empty commit for the second security PR', () => {
  assert.ok(
    read('.claude/skills/plan-security/SKILL.md').includes('git commit --allow-empty -m "docs(m<N>): 보안 검토 반영"'),
  );
});

test('worker and fix specs wait for CI and escalate when stuck', () => {
  for (const file of ['scripts/harness/worker-spec.md', 'scripts/harness/fix-spec.md']) {
    const t = read(file);
    assert.ok(t.includes('gh pr checks'), `${file}: gh pr checks 없음`);
    assert.ok(t.includes('--type escalation'), `${file}: escalation 송신 없음`);
  }
});

test('specs warn about guard-blocked title and body characters', () => {
  for (const file of [
    'scripts/harness/worker-spec.md',
    'scripts/harness/fix-spec.md',
    'scripts/harness/bug-spec.md',
    '.claude/skills/followup/SKILL.md',
  ]) {
    const t = read(file);
    assert.ok(t.includes('`--title`에는 `<`, `>`를 쓰지 않는다'), `${file}: --title 규칙 없음`);
    assert.ok(t.includes('heredoc 밖에는 `$(`·백틱을 두지 않는다'), `${file}: --body 규칙 없음`);
    assert.ok(t.includes('따옴표로 닫은 heredoc'), `${file}: heredoc 허용 문구 없음`);
  }
});

test('main skill records allow candidates in one issue and pages run-list', () => {
  const t = read('.claude/skills/main-session/SKILL.md');
  assert.ok(t.includes('harness-allow'), 'allow 후보 이슈 라벨 없음');
  assert.ok(t.includes('nextCursor'), 'run-list 페이지 넘김 없음');
});

test('decision-spec puts report link in 근거 when deferred', () => {
  assert.ok(read('scripts/harness/decision-spec.md').includes('`근거:`에 보고서 링크'));
});

test('decision-spec warns about guard-blocked comment forms', () => {
  const t = read('scripts/harness/decision-spec.md');
  assert.ok(t.includes('따옴표로 닫은 heredoc'), 'heredoc 허용 문구 없음');
  assert.ok(t.includes('heredoc 밖에는 `$(`·백틱을 두지 않는다'), '--body 규칙 없음');
  assert.ok(t.includes('`--body-file`·`-F`'), '--body-file 금지 없음');
});

test('worker-spec has context budget and session handoff sections', () => {
  const t = read('scripts/harness/worker-spec.md');
  for (const heading of ['## 문맥 아끼기', '## 세션 교대']) {
    assert.match(t, new RegExp(`^${heading}$`, 'm'), heading);
  }
  assert.ok(t.includes('node scripts/harness/plan-status.mjs --show'), 'plan-status --show 안내 없음');
  assert.ok(t.includes('교대(문맥 40%)'), '교대 보고 형식 없음');
});

test('fix, decision, bug specs have a session handoff section', () => {
  for (const file of [
    'scripts/harness/fix-spec.md',
    'scripts/harness/decision-spec.md',
    'scripts/harness/bug-spec.md',
  ]) {
    assert.match(read(file), /^## 세션 교대$/m, file);
  }
});

test('decision and bug sessions send without asking again, then show what was sent (#137)', () => {
  for (const p of ['scripts/harness/decision-spec.md', 'scripts/harness/bug-spec.md']) {
    const t = read(p);
    assert.ok(!t.includes('이대로 보낼까요'), `${p}: 보내기 전 재확인 문구가 남아 있음`);
    assert.ok(!/되읽어 주고 확인받/.test(t), `${p}: 보내기 전 재확인 단계가 남아 있음`);
    assert.ok(t.includes('조정자에게 이렇게 보냈습니다'), `${p}: 보낸 본문을 보여 주는 안내 없음`);
  }
  const d = read('scripts/harness/decision-spec.md');
  assert.ok(d.includes('답이 애매해 결정으로 읽기 어려울 때만 되묻는다'), '애매할 때만 되묻는 규칙 없음');
  // pr-review의 "머지"는 한 낱말 답만 머지로 본다(harness-137-merge-reconfirm 결정 B).
  assert.ok(d.includes('"머지" 한 낱말만 쓴 답일 때만 머지로 보낸다'), 'pr-review 머지 한 낱말 규칙 없음');
  // gate의 "완료"는 근거를 묻는 규칙을 유지한다.
  assert.ok(d.includes('"완료"라고 하면 근거'), 'gate 완료 근거 규칙 없음');
});

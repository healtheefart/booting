// 실행: node --test .claude/hooks/plan-cascade.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./plan-cascade.mjs', import.meta.url));

function plan(stage, status, reflected, body = '- [ ] **Step 1:** 할 일') {
  return `# M${stage} 계획\n\n**단계:** M${stage}\n**상태:** ${status}\n**앞 계획 반영:** ${reflected}\n\n### Task 1\n${body}\n`;
}

function project(plans) {
  const dir = mkdtempSync(join(tmpdir(), 'cascade-'));
  const plansDir = join(dir, 'docs', 'superpowers', 'plans');
  mkdirSync(plansDir, { recursive: true });
  for (const [name, content] of Object.entries(plans)) writeFileSync(join(plansDir, name), content);
  return { dir, plansDir };
}

function run(dir, mode, input) {
  const r = spawnSync(process.execPath, [SCRIPT, mode], {
    input: JSON.stringify(input ?? {}),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}

test('check: 완료된 계획이 없으면 아무것도 출력하지 않는다', () => {
  const { dir } = project({ 'a-m1.md': plan(1, '진행 중', '(없음)'), 'b-m2.md': plan(2, '진행 전', '(없음)') });
  assert.equal(run(dir, 'check', { hook_event_name: 'SessionStart' }), null);
});

test('check: M1 완료 후 M2·M3에 반영 표시가 없으면 연쇄 갱신을 알린다', () => {
  const { dir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] **Step 1:** 끝'),
    'b-m2.md': plan(2, '진행 전', '(없음)'),
    'c-m3.md': plan(3, '진행 전', 'M1(2026-11-24)'),
  });
  const out = run(dir, 'check', { hook_event_name: 'SessionStart' });
  const ctx = out.hookSpecificOutput.additionalContext;
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(ctx, /plan-cascade/);
  assert.match(ctx, /b-m2\.md/);
  assert.doesNotMatch(ctx, /c-m3\.md/);
});

test('check: 체크박스가 모두 찼는데 상태가 완료가 아니면 알린다', () => {
  const { dir } = project({ 'a-m1.md': plan(1, '진행 중', '(없음)', '- [x] **Step 1:** 끝') });
  const out = run(dir, 'check', { hook_event_name: 'SessionStart' });
  assert.match(out.hookSpecificOutput.additionalContext, /상태.*완료/);
});

test('check(PostToolUse): 계획 폴더 밖 파일을 고친 경우는 조용하다', () => {
  const { dir } = project({ 'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'), 'b-m2.md': plan(2, '진행 전', '(없음)') });
  const out = run(dir, 'check', {
    hook_event_name: 'PostToolUse',
    tool_input: { file_path: join(dir, 'src', 'x.ts') },
  });
  assert.equal(out, null);
});

test('check(PostToolUse): 계획 파일을 고친 경우 알린다', () => {
  const { dir, plansDir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 전', '(없음)'),
  });
  const out = run(dir, 'check', {
    hook_event_name: 'PostToolUse',
    tool_input: { file_path: join(plansDir, 'a-m1.md') },
  });
  assert.equal(out.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.match(out.hookSpecificOutput.additionalContext, /b-m2\.md/);
});

test('gate: 반영 안 된 이후 계획의 체크박스를 체크하면 막는다', () => {
  const { dir, plansDir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 전', '(없음)'),
  });
  const out = run(dir, 'gate', {
    tool_name: 'Edit',
    tool_input: {
      file_path: join(plansDir, 'b-m2.md'),
      old_string: '- [ ] **Step 1:**',
      new_string: '- [x] **Step 1:**',
    },
  });
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /plan-cascade/);
});

test('gate: 반영 표시를 다는 편집(체크박스 변화 없음)은 허용한다', () => {
  const { dir, plansDir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 전', '(없음)'),
  });
  const out = run(dir, 'gate', {
    tool_name: 'Edit',
    tool_input: {
      file_path: join(plansDir, 'b-m2.md'),
      old_string: '**앞 계획 반영:** (없음)',
      new_string: '**앞 계획 반영:** M1(2026-11-24)',
    },
  });
  assert.equal(out, null);
});

test('gate: 연쇄 갱신이 남아 있으면 코드 파일 쓰기를 막는다', () => {
  const { dir } = project({ 'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'), 'b-m2.md': plan(2, '진행 전', '(없음)') });
  const out = run(dir, 'gate', {
    tool_name: 'Write',
    tool_input: { file_path: join(dir, 'src', 'lib', 'x.ts'), content: 'x' },
  });
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
});

test('gate: 연쇄 갱신이 끝났으면 코드 파일 쓰기를 허용한다', () => {
  const { dir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 중', 'M1(2026-11-24)'),
  });
  const out = run(dir, 'gate', {
    tool_name: 'Write',
    tool_input: { file_path: join(dir, 'src', 'lib', 'x.ts'), content: 'x' },
  });
  assert.equal(out, null);
});

test('gate: 문서 파일(docs/) 쓰기는 연쇄 갱신 중에도 허용한다', () => {
  const { dir } = project({ 'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'), 'b-m2.md': plan(2, '진행 전', '(없음)') });
  const out = run(dir, 'gate', {
    tool_name: 'Write',
    tool_input: { file_path: join(dir, 'docs', 'specs', 'x.md'), content: 'x' },
  });
  assert.equal(out, null);
});

test('check: 반영 줄의 설명 문장에 나오는 M1은 반영으로 치지 않는다(M<n>(날짜) 형식만 인정)', () => {
  const { dir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 전', '(아직 없음 — M1 완료 후 plan-cascade가 채운다)'),
  });
  const out = run(dir, 'check', { hook_event_name: 'SessionStart' });
  assert.match(out.hookSpecificOutput.additionalContext, /b-m2\.md/);
});

test('check: 물을 것이 붙은 반영 표시도 반영으로 친다', () => {
  const { dir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 전', 'M1(2026-11-30, 물을 것 1건)'),
  });
  assert.equal(run(dir, 'check', { hook_event_name: 'SessionStart' }), null);
});

// ---- 반영이 남은 기본 상황 ----
function pendingProject(m2Body) {
  return project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 전', '(없음)', m2Body),
  });
}
const isDeny = (out) => out?.hookSpecificOutput?.permissionDecision === 'deny';

test('gate: 대체 문자열의 $& 를 특수 패턴으로 해석하지 않는다', () => {
  // Edit 도구는 new_string을 문자 그대로 넣는다. '$&'가 해석되면 '- [x] a' 줄이 하나 더 생긴 것으로 잘못 판정한다.
  const { dir, plansDir } = pendingProject('- [x] a');
  const out = run(dir, 'gate', {
    tool_name: 'Edit',
    tool_input: { file_path: join(plansDir, 'b-m2.md'), old_string: '- [x] a', new_string: '- [x] a\n$&' },
  });
  assert.equal(out, null);
});

test('gate: 체크 하나를 풀고 다른 하나를 체크하는 편집도 막는다', () => {
  const { dir, plansDir } = pendingProject('- [x] a\n- [ ] b');
  const out = run(dir, 'gate', {
    tool_name: 'Edit',
    tool_input: {
      file_path: join(plansDir, 'b-m2.md'),
      old_string: '- [x] a\n- [ ] b',
      new_string: '- [ ] a\n- [x] b',
    },
  });
  assert.ok(isDeny(out));
});

test('gate: 반영 안 된 계획의 **상태:** 줄을 바꾸면 막는다', () => {
  const { dir, plansDir } = pendingProject();
  const out = run(dir, 'gate', {
    tool_name: 'Edit',
    tool_input: { file_path: join(plansDir, 'b-m2.md'), old_string: '**상태:** 진행 전', new_string: '**상태:** 완료' },
  });
  assert.ok(isDeny(out));
});

test('gate: 반영 안 된 계획의 **단계:** 줄을 바꾸면 막는다', () => {
  const { dir, plansDir } = pendingProject();
  const out = run(dir, 'gate', {
    tool_name: 'Edit',
    tool_input: { file_path: join(plansDir, 'b-m2.md'), old_string: '**단계:** M2', new_string: '**단계:** M0' },
  });
  assert.ok(isDeny(out));
});

test('gate: MultiEdit로 체크박스를 체크하면 막는다', () => {
  const { dir, plansDir } = pendingProject();
  const out = run(dir, 'gate', {
    tool_name: 'MultiEdit',
    tool_input: {
      file_path: join(plansDir, 'b-m2.md'),
      edits: [
        { old_string: '**앞 계획 반영:** (없음)', new_string: '**앞 계획 반영:** (아직)' },
        { old_string: '- [ ] **Step 1:**', new_string: '- [x] **Step 1:**' },
      ],
    },
  });
  assert.ok(isDeny(out));
});

test('gate: 반영 없이 [x]가 든 이후 단계 새 계획 파일을 Write하면 막는다', () => {
  const { dir, plansDir } = pendingProject();
  const out = run(dir, 'gate', {
    tool_name: 'Write',
    tool_input: { file_path: join(plansDir, 'c-m3.md'), content: plan(3, '진행 중', '(없음)', '- [x] a') },
  });
  assert.ok(isDeny(out));
});

test('gate: 체크 없는 새 계획 파일 Write는 허용한다', () => {
  const { dir, plansDir } = pendingProject();
  const out = run(dir, 'gate', {
    tool_name: 'Write',
    tool_input: { file_path: join(plansDir, 'c-m3.md'), content: plan(3, '진행 전', '(없음)') },
  });
  assert.equal(out, null);
});

test('gate: Windows 절대경로(C:\\...)의 코드 파일도 막는다', { skip: process.platform !== 'win32' }, () => {
  const { dir } = pendingProject();
  const file = `${dir.replace(/\//g, '\\')}\\src\\lib\\x.ts`;
  assert.match(file, /^[A-Za-z]:\\/);
  const out = run(dir, 'gate', { tool_name: 'Write', tool_input: { file_path: file, content: 'x' } });
  assert.ok(isDeny(out));
});

test('gate: Git Bash 경로(/c/Users/...)도 프로젝트 안쪽으로 판정한다', { skip: process.platform !== 'win32' }, () => {
  const { dir, plansDir } = pendingProject();
  const toGitBash = (p) => p.replace(/^([A-Za-z]):[\\/]/, (_, d) => `/${d.toLowerCase()}/`).replace(/\\/g, '/');
  const code = run(dir, 'gate', {
    tool_name: 'Write',
    tool_input: { file_path: toGitBash(join(dir, 'src', 'x.ts')), content: 'x' },
  });
  assert.ok(isDeny(code));
  const planEdit = run(dir, 'gate', {
    tool_name: 'Edit',
    tool_input: {
      file_path: toGitBash(join(plansDir, 'b-m2.md')),
      old_string: '- [ ] **Step 1:**',
      new_string: '- [x] **Step 1:**',
    },
  });
  assert.ok(isDeny(planEdit));
});

// ---- gate-shell: Bash/PowerShell 명령 ----
for (const [tool, command] of [
  ['Bash', 'echo x > src/lib/x.ts'],
  ['Bash', 'cat a >> app/index.tsx'],
  ['Bash', "sed -i 's/a/b/' src/lib/x.ts"],
  ['Bash', 'echo x | tee supabase/migrations/1.sql'],
  ['Bash', 'mv tmp.ts modules/x.ts'],
  ['Bash', 'cp tmp.ts scripts/x.ts'],
  ['Bash', 'rm -rf src/lib'],
  ['PowerShell', "Set-Content -Path src\\lib\\x.ts -Value 'x'"],
  ['PowerShell', "Add-Content src/lib/x.ts 'x'"],
  ['PowerShell', "'x' | Out-File app\\x.tsx"],
  ['PowerShell', 'New-Item -ItemType File src\\x.ts'],
  ['PowerShell', 'Move-Item a.ts src\\a.ts'],
  ['PowerShell', 'Copy-Item a.ts src\\a.ts'],
  ['PowerShell', 'Remove-Item src\\a.ts'],
]) {
  test(`gate-shell: 연쇄 갱신이 남아 있으면 코드 경로 쓰기 명령을 막는다 (${tool}: ${command})`, () => {
    const { dir } = pendingProject();
    assert.ok(isDeny(run(dir, 'gate-shell', { tool_name: tool, tool_input: { command } })));
  });
}

test('gate-shell: 반영 안 된 계획 파일에 [x]를 쓰는 명령을 막는다', () => {
  const { dir } = pendingProject();
  const out = run(dir, 'gate-shell', {
    tool_name: 'Bash',
    tool_input: { command: "sed -i 's/- \\[ \\]/- [x]/' docs/superpowers/plans/b-m2.md" },
  });
  assert.ok(isDeny(out));
});

for (const command of [
  'npx jest src/lib',
  'cat src/lib/x.ts 2>&1',
  'npx tsc --noEmit > /dev/null',
  'echo x > docs/x.md',
]) {
  test(`gate-shell: 읽기·검사 명령이나 코드 밖 쓰기는 허용한다 (${command})`, () => {
    const { dir } = pendingProject();
    assert.equal(run(dir, 'gate-shell', { tool_name: 'Bash', tool_input: { command } }), null);
  });
}

test('gate-shell: 연쇄 갱신이 끝났으면 코드 경로 쓰기도 허용한다', () => {
  const { dir } = project({
    'a-m1.md': plan(1, '완료', '(없음)', '- [x] a'),
    'b-m2.md': plan(2, '진행 중', 'M1(2026-11-24)'),
  });
  assert.equal(run(dir, 'gate-shell', { tool_name: 'Bash', tool_input: { command: 'echo x > src/x.ts' } }), null);
});

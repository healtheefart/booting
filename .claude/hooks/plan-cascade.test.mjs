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

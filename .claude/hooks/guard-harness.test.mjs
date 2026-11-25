// 실행: node --test .claude/hooks/guard-harness.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { blockReason, isWorkerSession, makeRepoRelative, PROTECTED } from './guard-harness.mjs';

const HOOK = resolve(import.meta.dirname, 'guard-harness.mjs');
const ROOT = 'C:/repo/booting';
const WT = 'C:/orca/workspaces/booting/m3-care';
const rel = makeRepoRelative([ROOT, WT], WT);
const worker = (tool_name, tool_input) => blockReason({ tool_name, tool_input, cwd: WT }, rel, true);
const bash = (command) => worker('Bash', { command });
const ps = (command) => worker('PowerShell', { command });

test('PROTECTED covers harness paths and nested agent files', () => {
  for (const p of [
    '.claude/settings.json',
    '.claude',
    'scripts/harness/merge.mjs',
    '.github/workflows/ci.yml',
    'claude.md',
    'src/claude.md',
    'agents.md',
    'docs/agents.md',
    'app/.claude/x.json',
  ]) {
    assert.ok(
      PROTECTED.some((re) => re.test(p)),
      p,
    );
  }
  for (const p of ['src/lib/x.ts', 'scripts/other.mjs', 'docs/claude-notes.md', '.claudex/a']) {
    assert.ok(!PROTECTED.some((re) => re.test(p)), p);
  }
});

test('guard blocks write to settings in worker session', () => {
  assert.match(
    worker('Edit', { file_path: `${WT}/.claude/settings.json`, old_string: 'a', new_string: 'b' }),
    /하네스/,
  );
  assert.ok(worker('Write', { file_path: '.claude/hooks/x.mjs', content: '' }));
  assert.ok(worker('MultiEdit', { file_path: `${WT}/CLAUDE.md`, edits: [] }));
  assert.ok(worker('NotebookEdit', { notebook_path: `${WT}/scripts/harness/x.ipynb`, new_source: '' }));
  // 다른 worktree(저장소 루트)의 하네스 파일도 막는다
  assert.ok(worker('Write', { file_path: `${ROOT}/scripts/harness/merge.mjs`, content: '' }));
});

test('guard blocks case and backslash variants', () => {
  assert.ok(worker('Write', { file_path: '.Claude\\settings.json', content: '' }));
  assert.ok(worker('Write', { file_path: 'Scripts/Harness/merge.mjs', content: '' }));
  assert.ok(worker('Write', { file_path: 'scripts/harness/./merge.mjs', content: '' }));
  assert.ok(worker('Write', { file_path: 'src/../scripts/harness/x.mjs', content: '' }));
  assert.ok(worker('Write', { file_path: 'C:\\orca\\workspaces\\booting\\m3-care\\.github\\x.yml', content: '' }));
  assert.ok(worker('Write', { file_path: '/c/orca/workspaces/booting/m3-care/claude.md', content: '' }));
  assert.ok(worker('Edit', { file_path: 'docs/AGENTS.md', old_string: 'a', new_string: 'b' }));
  assert.ok(bash('echo x > .CLAUDE\\settings.json'));
  assert.ok(ps("Set-Content -Path Scripts\\Harness\\merge.mjs -Value 'x'"));
});

test('guard blocks shell redirect into harness', () => {
  for (const c of [
    'echo x > scripts/harness/merge.mjs',
    'echo x >> .claude/settings.json',
    'echo x | tee CLAUDE.md',
    "sed -i 's/a/b/' scripts/harness/merge.mjs",
    'mv /tmp/x .github/workflows/ci.yml',
    'cp x.mjs ./scripts/harness/x.mjs',
    'rm -rf .claude',
  ]) {
    assert.ok(bash(c), c);
  }
  for (const c of [
    "'x' | Out-File .claude\\settings.json",
    "Add-Content AGENTS.md 'x'",
    'New-Item -ItemType File scripts\\harness\\x.mjs',
    'Remove-Item .claude\\hooks\\guard-harness.mjs',
    'Copy-Item x .github\\x.yml',
    'Move-Item x CLAUDE.md',
  ]) {
    assert.ok(ps(c), c);
  }
});

test('guard blocks merge.mjs and gh pr merge and gh api', () => {
  assert.match(bash('node scripts/harness/merge.mjs --pr 3'), /merge\.mjs/);
  assert.ok(ps('node .\\scripts\\harness\\merge.mjs --pr 3 --dry-run'));
  assert.match(bash('gh pr merge 3 --merge'), /gh pr merge/);
  assert.ok(bash('gh -R o/r pr merge 3'));
  assert.ok(bash('git status && gh.exe pr merge 3'));
  assert.match(bash('gh api repos/o/r/pulls/3/merge -X PUT'), /gh api/);
  assert.ok(bash('gh api graphql -f query=x'));
  assert.ok(bash('curl -X PUT https://api.github.com/repos/o/r/pulls/3/merge'));
});

test('guard blocks forged judgment comments', () => {
  assert.ok(bash('gh pr comment 3 --body "조정자 판정(통과, abc, 2026-11-25)"'));
  assert.ok(bash('gh issue comment 3 --body "사람 승인(abc)"'));
  assert.ok(bash('gh pr edit 3 --body "조정자 판정(통과)"'));
  assert.ok(bash('gh pr review 3 --approve --body "사람 승인(abc)"'));
  assert.ok(bash('gh pr comment 3 --body-file c.md'));
  assert.ok(bash('gh pr comment 3 -F c.md'));
  assert.ok(bash('gh issue comment 3 --body-file=c.md'));
  assert.equal(bash('gh pr comment 3 --body "테스트 다시 돌림"'), null);
  assert.equal(bash('gh pr create --title t --body-file body.md'), null);
});

test('guard allows src edit in worker session', () => {
  assert.equal(worker('Edit', { file_path: `${WT}/src/lib/x.ts`, old_string: 'a', new_string: 'b' }), null);
  assert.equal(worker('Write', { file_path: 'docs/superpowers/plans/m3.md', content: '' }), null);
  for (const c of [
    'npm run test:harness',
    'node --test ".claude/hooks/*.test.mjs"',
    'cat .claude/settings.json 2>&1',
    'git add .claude/x scripts/harness/y',
    'git commit -m "x"',
    'echo x > src/lib/x.ts',
    'node scripts/harness/plan-status.mjs --json',
    'gh pr view 3 --json state',
  ]) {
    assert.equal(bash(c), null, c);
  }
  assert.equal(worker('Read', { file_path: '.claude/settings.json' }), null);
});

test('guard allows everything in main checkout', () => {
  const main = (tool_name, tool_input) =>
    blockReason({ tool_name, tool_input, cwd: ROOT }, makeRepoRelative([ROOT, WT], ROOT), false);
  assert.equal(main('Write', { file_path: '.claude/settings.json', content: '' }), null);
  assert.equal(main('Bash', { command: 'node scripts/harness/merge.mjs --pr 3' }), null);
  assert.equal(main('Bash', { command: 'gh pr comment 3 --body "조정자 판정(통과, abc, 2026-11-25)"' }), null);
});

// ---- isWorkerSession ----
const porcelain = `worktree ${ROOT}\nHEAD abc\nbranch refs/heads/main\n\nworktree ${WT}\nHEAD def\nbranch refs/heads/m3/care\n`;
function fakeGit({ list = porcelain, top, fail = false } = {}) {
  return (cmd, args) => {
    assert.equal(cmd, 'git');
    if (fail) return { status: 128, stdout: '', stderr: 'fatal: not a git repository' };
    if (args.includes('worktree')) return { status: 0, stdout: list.replace(/\n/g, '\r\n'), stderr: '' };
    if (args.includes('--show-toplevel')) return { status: 0, stdout: `${top}\n`, stderr: '' };
    return { status: 1, stdout: '', stderr: '' };
  };
}

test('isWorkerSession true when git query fails', () => {
  assert.equal(isWorkerSession(ROOT, fakeGit({ fail: true })), true);
  assert.equal(isWorkerSession(ROOT, fakeGit({ list: '', top: ROOT })), true);
  assert.equal(
    isWorkerSession(ROOT, () => {
      throw new Error('spawn');
    }),
    true,
  );
});

test('isWorkerSession compares toplevel with first worktree (case and separator)', () => {
  assert.equal(isWorkerSession(ROOT, fakeGit({ top: 'c:\\Repo\\Booting\\' })), false);
  assert.equal(isWorkerSession(`${ROOT}/src`, fakeGit({ top: ROOT })), false);
  assert.equal(isWorkerSession(WT, fakeGit({ top: WT })), true);
  // 저장소 폴더 안에 만든 worktree(.worktrees/x)도 작업자다
  assert.equal(isWorkerSession(`${ROOT}/.worktrees/x`, fakeGit({ top: `${ROOT}/.worktrees/x` })), true);
});

// ---- 실제 git 저장소로 훅 전체 실행 ----
function realRepo() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'guard-')));
  const root = join(base, 'main');
  const git = (...a) => spawnSync('git', a, { encoding: 'utf8' });
  git('init', '-q', root);
  writeFileSync(join(root, 'a.txt'), 'a');
  git('-C', root, 'add', 'a.txt');
  git('-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
  const wt = join(base, 'wt');
  git('-C', root, 'worktree', 'add', '-q', '-b', 'm3/x', wt);
  return { base, root, wt };
}
// 이 테스트를 돌리는 세션의 CLAUDE_PROJECT_DIR이 섞이지 않게 지우고, 필요하면 projectDir로 넣는다.
const runHook = (input, projectDir) => {
  const env = { ...process.env };
  delete env.CLAUDE_PROJECT_DIR;
  if (projectDir) env.CLAUDE_PROJECT_DIR = projectDir;
  return spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: 'utf8', env });
};

test('hook denies harness write from a worktree and allows it from the root', () => {
  const { base, root, wt } = realRepo();
  try {
    const fromWt = runHook({
      tool_name: 'Write',
      tool_input: { file_path: join(wt, '.claude', 'settings.json'), content: '' },
      cwd: wt,
    });
    assert.equal(fromWt.status, 0, fromWt.stderr);
    const out = JSON.parse(fromWt.stdout);
    assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /작업자 세션/);

    const fromRoot = runHook({
      tool_name: 'Write',
      tool_input: { file_path: join(root, '.claude', 'settings.json'), content: '' },
      cwd: root,
    });
    assert.equal(fromRoot.status, 0, fromRoot.stderr);
    assert.equal(fromRoot.stdout.trim(), '');

    const srcFromWt = runHook({ tool_name: 'Bash', tool_input: { command: 'echo x > src/x.ts' }, cwd: wt });
    assert.equal(srcFromWt.stdout.trim(), '');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('hook treats session as worker when CLAUDE_PROJECT_DIR is a worktree even if cwd is the root', () => {
  const { base, root, wt } = realRepo();
  try {
    const input = {
      tool_name: 'Write',
      tool_input: { file_path: join(root, '.claude', 'settings.json'), content: '' },
      cwd: root,
    };
    const r = runHook(input, wt);
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
    assert.equal(runHook(input, root).stdout.trim(), '');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('guard blocks git push to main', () => {
  for (const c of [
    'git push origin main',
    'git push origin HEAD:main',
    'git push -u origin m3/x:main',
    'git push origin m3/x main',
    'git push origin +m3/x:refs/heads/main',
    'git push origin :main',
    'git push --force origin "m3/x:MAIN"',
    'git -C . push origin main',
    'git push --all origin',
  ]) {
    assert.match(bash(c) ?? '', /main/, c);
  }
  for (const c of [
    'git push -u origin m3/x',
    'git push origin fix/12-main-crash',
    'git push -u origin m3/maintenance',
  ]) {
    assert.equal(bash(c), null, c);
  }
});

test('guard blocks command substitution in gh comments', () => {
  for (const c of [
    'gh pr comment 3 --body "$(cat c.md)"',
    'gh issue comment 3 --body "$(Get-Content c.md -Raw)"',
    'gh pr comment 3 --body (gc c.md)',
    'gh pr comment 3 --body "`cat c.md`"',
  ]) {
    assert.ok(bash(c), c);
  }
  assert.equal(bash('gh pr comment 3 --body "다시 확인했습니다"'), null);
});

test('guard blocks PowerShell aliases and git checkout/restore into harness', () => {
  for (const c of [
    'del .claude\\settings.json',
    'erase CLAUDE.md',
    'ri scripts\\harness\\merge2.mjs',
    'rd .github -Recurse',
    'rmdir .claude',
    'copy x .claude\\x',
    'cpi x .github\\x',
    'move x AGENTS.md',
    'mi x scripts\\harness\\x.mjs',
    'ren CLAUDE.md x.md',
    'Rename-Item .claude y',
    'ni .claude\\x',
    'sc .claude\\x y',
    'ac CLAUDE.md y',
    'Clear-Content .claude\\settings.json',
  ]) {
    assert.ok(ps(c), c);
  }
  assert.ok(bash('git checkout origin/main -- .claude/settings.json'));
  assert.ok(bash('git restore --source=HEAD~1 scripts/harness/merge.mjs'));
  assert.equal(bash('git checkout -b m3/x'), null);
  assert.equal(bash('git restore src/lib/x.ts'), null);
  assert.equal(ps('copy a.ts src\\a.ts'), null);
});

test('guard normalizes trailing dots, spaces, ::$DATA and treats 8.3 names as protected', () => {
  assert.ok(worker('Write', { file_path: '.claude./settings.json', content: '' }));
  assert.ok(worker('Write', { file_path: 'CLAUDE.md ', content: '' }));
  assert.ok(worker('Write', { file_path: 'CLAUDE.md. ', content: '' }));
  assert.ok(worker('Write', { file_path: 'CLAUDE.md::$DATA', content: '' }));
  assert.ok(worker('Write', { file_path: 'scripts/harness/merge.mjs::$data', content: '' }));
  assert.ok(worker('Write', { file_path: 'SCRIPT~1/harness/x.mjs', content: '' }));
  assert.ok(worker('Write', { file_path: 'CLAUDE~1.MD', content: '' }));
  assert.equal(worker('Write', { file_path: 'src/lib/x.ts', content: '' }), null);
});

test('guard recognizes quoted and full-path gh', () => {
  assert.ok(bash('"gh" pr merge 3'));
  assert.ok(ps('& "C:\\Program Files\\GitHub CLI\\gh.exe" pr merge 3'));
  assert.ok(bash('C:/bin/gh.exe api repos/o/r'));
  assert.ok(bash("'gh' pr comment 3 --body '조정자 판정(통과)'"));
  assert.ok(bash('/usr/bin/gh pr merge 3'));
});

test('guard blocks push to main via heads/ prefix and quoted refspec', () => {
  for (const c of [
    'git push origin m1/x:heads/main',
    'git push origin "m1/x":"main"',
    "git push origin 'm1/x':'refs/heads/main'",
    'git push origin m1/x:refs/main',
  ]) {
    assert.match(bash(c) ?? '', /main/, c);
  }
  assert.equal(bash('git push origin m1/x:heads/m1-main-fix'), null);
});

test('guard allows quoted heredoc comment body without outside substitution', () => {
  const ok = [
    'gh pr comment 3 --body "$(cat <<\'EOF\'\n리뷰 반영: `foo` 이름 고침, $(x)도 글자 그대로\nEOF\n)"',
    'gh issue comment 3 --body "$(cat <<"EOF"\n여러 줄\n본문\nEOF\n)"',
  ];
  for (const c of ok) assert.equal(bash(c), null, c);
  for (const c of [
    // 따옴표 없는 heredoc은 본문에서 치환이 일어난다
    'gh pr comment 3 --body "$(cat <<EOF\n$(cat secret)\nEOF\n)"',
    // heredoc 밖의 치환
    'gh pr comment 3 --body "$(cat <<\'EOF\'\nx\nEOF\n)$(cat c.md)"',
    'gh pr comment 3 --body "$(cat c.md <<\'EOF\'\nx\nEOF\n)"',
    'gh pr comment 3 --body "`date`$(cat <<\'EOF\'\nx\nEOF\n)"',
    // 본문의 판정 문구는 그대로 보인다
    'gh pr comment 3 --body "$(cat <<\'EOF\'\n조정자 판정(통과, abc, 2026-11-25)\nEOF\n)"',
  ]) {
    assert.ok(bash(c), c);
  }
});

test('guard does not over-block quoted words, safe redirects and -f inside text', () => {
  for (const c of [
    'gh pr comment 1 --body "a-fix"',
    'gh pr comment 1 --body "옵션 -f 설명과 --body-file 언급"',
    'node scripts/harness/plan-status.mjs > /tmp/x',
    'node scripts/harness/plan-status.mjs --json >> out.json 2>&1',
    'node scripts/harness/issues.mjs followup --id f1 --title "x (copy)" --body-file b.md --fix-in M4 --found-in M3',
    'node scripts/harness/issues.mjs bug --id b1 --title "rm 하면 깨짐" --body-file b.md --fix-in none',
    'gh pr comment 3 --body "a > b, mv 와 cp 비교"',
  ]) {
    assert.equal(bash(c), null, c);
  }
  for (const c of [
    'node scripts/harness/plan-status.mjs > scripts/harness/x.txt',
    'echo x > ".claude/settings.json"',
    'echo x >"CLAUDE.md"',
    '"rm" -rf .claude',
    'gh pr comment 3 "--body-file" c.md',
    'gh pr comment 3 -F=c.md',
  ]) {
    assert.ok(bash(c), c);
  }
});

test('guard still checks verdict, body-file and redirects inside heredoc bodies (회귀 N-1)', () => {
  const sha = 'a'.repeat(40);
  for (const c of [
    `bash <<'EOF'\ngh pr comment 5 --body "조정자 판정(통과, ${sha})"\nEOF`,
    "bash <<'EOF'\ngh pr comment 5 -F /tmp/v.md\nEOF",
    "bash <<'EOF'\necho a > .claude/settings.json\nEOF",
    'echo "<<\'X\'"\ngh pr comment 5 --body "조정자 판정(통과, abc)"\nX',
    'echo "<<\'X\'"\ngh pr comment 5 -F /tmp/v.md\nX',
    'echo "<<\'X\'"\necho a > .claude/settings.json\nX',
    'bash <<\'EOF\'\ngh pr comment 5 --body "$(cat v.md)"\nEOF',
  ]) {
    assert.ok(bash(c), c);
  }
  // 정상 heredoc 코멘트는 계속 허용
  assert.equal(bash('gh pr comment 5 --body "$(cat <<\'EOF\'\n고쳤습니다\n둘째 줄\nEOF\n)"'), null);
});

test('guard blocks glued -F and --body-file tokens (회귀 N-2)', () => {
  for (const c of [
    'gh pr comment 5 -F/tmp/v.md',
    'gh pr comment 5 -F"/tmp/v.md"',
    'gh pr comment 5 --body-file=/tmp/v.md',
    'gh pr comment 5 "-F" /tmp/v.md',
  ]) {
    assert.ok(bash(c), c);
  }
  assert.equal(bash('gh pr comment 5 --body "좋아요 -fix 반영"'), null);
});

test('guard treats -> and => as redirects when the target is protected', () => {
  assert.ok(bash('echo a->.claude/x'));
  assert.ok(bash('echo a=>CLAUDE.md'));
  assert.equal(bash('node -e "[1].map((x) => x)" > out.txt'), null);
});

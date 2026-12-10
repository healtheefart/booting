import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  scanDiff,
  definerWithoutSearchPath,
  newDependencies,
  PROTECTED_DOCS,
  GALLERY_ALLOW,
  main,
} from './risk-scan.mjs';

/** 파일 하나의 추가 줄만 담은 최소 통합 diff(추가 줄은 새 파일 10번째 줄부터). */
function diffOf(file, added, removed = []) {
  const rm = removed.map((l) => `-${l}`);
  const ad = added.map((l) => `+${l}`);
  return [
    `diff --git a/${file} b/${file}`,
    `--- a/${file}`,
    `+++ b/${file}`,
    `@@ -1,${removed.length} +10,${added.length} @@`,
    ...rm,
    ...ad,
    '',
  ].join('\n');
}
const rules = (diff) => scanDiff(diff).map((f) => f.rule);

test('flags disable rls in migration', () => {
  const f = scanDiff(
    diffOf('supabase/migrations/1.sql', ['create table x();', 'alter table x disable row level security;']),
  );
  assert.deepEqual(
    f.map((x) => [x.rule, x.file, x.line]),
    [
      ['sql-create-table', 'supabase/migrations/1.sql', 10],
      ['sql-disable-rls', 'supabase/migrations/1.sql', 11],
    ],
  );
  assert.ok(f[1].reason.length > 0);
});

test('ignores removed lines', () => {
  assert.deepEqual(
    scanDiff(diffOf('supabase/migrations/1.sql', [], ['alter table x disable row level security;'])),
    [],
  );
});

test('flags drop policy and alter policy and grant anon', () => {
  const d = diffOf('supabase/migrations/1.sql', [
    'drop policy "p" on x;',
    'alter policy "p" on x using (a = b);',
    'grant select on x to anon;',
  ]);
  assert.deepEqual(rules(d), ['sql-drop-policy', 'sql-alter-policy', 'sql-grant-anon']);
});

test('flags using true', () => {
  assert.deepEqual(rules(diffOf('a.sql', ['create policy p on x using (true);'])), ['sql-true-policy']);
  assert.deepEqual(rules(diffOf('a.sql', ['  with check(  TRUE )'])), ['sql-true-policy']);
  assert.deepEqual(rules(diffOf('a.sql', ['create policy p on x using (a = true);'])), []);
});

test('flags definer without search_path', () => {
  const sql = 'create or replace function f() returns int language sql security definer as $$ select 1; $$;';
  assert.deepEqual(definerWithoutSearchPath(sql), [1]);
  const f = scanDiff(diffOf('supabase/migrations/2.sql', ['-- c', sql]));
  assert.deepEqual(
    f.map((x) => [x.rule, x.line]),
    [['sql-definer-no-search-path', 11]],
  );
});

test('passes definer with set search_path = empty', () => {
  const sql = "create function f() returns int language sql security definer set search_path = '' as $$ select 1; $$;";
  assert.deepEqual(definerWithoutSearchPath(sql), []);
  const after =
    "create function g() returns int as $$ select 1; $$ language sql security definer set search_path = '';";
  assert.deepEqual(definerWithoutSearchPath(after), []);
  assert.deepEqual(definerWithoutSearchPath('create function h() returns int as $$ select 1; $$ language sql;'), []);
});

test('definer check is per statement and CRLF-safe', () => {
  const sql = [
    "create function a() returns int as $$ begin; return 1; end; $$ language plpgsql security definer set search_path = '';",
    'create function b() returns int as $$ begin; return 1; end; $$ language plpgsql',
    '  security definer;',
  ].join('\r\n');
  assert.deepEqual(definerWithoutSearchPath(sql), [2]);
});

test('flags public bucket', () => {
  const d = diffOf('supabase/migrations/3.sql', [
    "insert into storage.buckets (id, name, public) values ('v','v', true);",
  ]);
  assert.deepEqual(rules(d), ['storage-public-bucket']);
  const priv = diffOf('supabase/migrations/3.sql', [
    "insert into storage.buckets (id, name, public) values ('v','v', false);",
  ]);
  assert.deepEqual(rules(priv), []);
});

test('flags service_role in src', () => {
  assert.deepEqual(rules(diffOf('src/lib/x.ts', ['const k = process.env.SUPABASE_SERVICE_ROLE_KEY;'])), [
    'app-service-role',
  ]);
  assert.deepEqual(rules(diffOf('src/lib/x.ts', ["const k = 'sb_secret_abc';"])), ['app-service-role']);
  assert.deepEqual(rules(diffOf('src/lib/x.ts', ['// service_role'])), ['app-service-role']);
});

test('allows service_role in supabase/functions', () => {
  const d = diffOf('supabase/functions/push/index.ts', ["const k = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');"]);
  assert.deepEqual(rules(d), []);
});

test('flags gallery picker outside chat photo', () => {
  assert.deepEqual(rules(diffOf('src/features/care/a.tsx', ["import * as P from 'expo-image-picker';"])), [
    'app-gallery-picker',
  ]);
  assert.deepEqual(rules(diffOf('app/b.tsx', ['await launchImageLibraryAsync({});'])), ['app-gallery-picker']);
  assert.deepEqual(rules(diffOf('src/features/chat/photo/pick.ts', ['await launchImageLibraryAsync({});'])), []);
});

test('flags document picker and photo library modules, even in chat photo (#143)', () => {
  for (const m of ['expo-document-picker', 'expo-media-library']) {
    assert.deepEqual(
      rules(diffOf('src/features/care/a.tsx', [`import * as P from '${m}';`])),
      ['app-gallery-picker'],
      m,
    );
    assert.deepEqual(rules(diffOf('app/b.tsx', [`const P = require('${m}/next');`])), ['app-gallery-picker'], m);
    // 채팅 사진 폴더는 사진 고르기(expo-image-picker)만 허용한다. 파일 고르기·사진 앱 읽기는 lint가 거기서도 막는다.
    assert.deepEqual(rules(diffOf('src/features/chat/photo/pick.ts', [`import * as P from '${m}';`])), [
      'app-gallery-picker',
    ]);
  }
  assert.deepEqual(rules(diffOf('src/features/chat/photo/pick.ts', ["import * as P from 'expo-image-picker';"])), []);
});

test('skips gallery rule in the lint rule test that checks the ban (#143)', () => {
  const line = ["it('막는다', () => expectError(\"import x from 'expo-image-picker';\"));"];
  assert.deepEqual(rules(diffOf('scripts/lint-rules.test.ts', line)), []);
  // 다른 테스트 파일은 그대로 본다.
  assert.deepEqual(rules(diffOf('src/features/care/a.test.ts', line)), ['app-gallery-picker']);
  // 같은 파일이어도 다른 규칙은 그대로 본다.
  assert.deepEqual(rules(diffOf('scripts/lint-rules.test.ts', ["const k = 'sb_secret_abc';"])), ['app-service-role']);
});

test('gallery rule covers every module in eslint GALLERY_MODULES (#143)', () => {
  const src = readFileSync(new URL('../../eslint.config.js', import.meta.url), 'utf8');
  const list = /const GALLERY_MODULES = \[([^\]]*)\]/.exec(src);
  assert.ok(list, 'eslint.config.js에서 GALLERY_MODULES를 찾지 못함');
  const mods = [...list[1].matchAll(/'([^'*\s,]+)'/g)].map((x) => x[1]);
  // 목록에서 빠져도 알 수 있게 세 모듈을 고정한다.
  for (const m of ['expo-image-picker', 'expo-media-library', 'expo-document-picker']) assert.ok(mods.includes(m), m);
  for (const m of mods)
    assert.deepEqual(rules(diffOf('src/a.ts', [`import x from '${m}';`])), ['app-gallery-picker'], m);
  // 네이티브 모듈 이름(#142)과 파일 고르기 함수도 같은 규칙이 본다.
  const natives = /GALLERY_LOAD_SYNTAX = galleryLoadSyntax\([^[]*\[([^\]]*)\]/.exec(src);
  assert.ok(natives, 'eslint.config.js에서 GALLERY_LOAD_SYNTAX 네이티브 이름을 찾지 못함');
  const names = [...natives[1].matchAll(/'([^'\s,]+)'/g)].map((x) => x[1]);
  assert.ok(names.length >= 3);
  assert.ok(src.includes("property.name='pickFileAsync'"), 'PICK_FILE_SYNTAX가 바뀜');
  for (const m of [...names, 'pickFileAsync'])
    assert.deepEqual(rules(diffOf('src/a.ts', [`const x = load('${m}');`])), ['app-gallery-picker'], m);
});

test('chat photo folder still flags document and photo library native names (#143)', () => {
  for (const line of [
    "requireNativeModule('ExpoMediaLibrary');",
    "requireNativeModule('ExpoDocumentPicker');",
    'await File.pickFileAsync();',
  ])
    assert.deepEqual(rules(diffOf('src/features/chat/photo/pick.ts', [line])), ['app-gallery-picker'], line);
  assert.deepEqual(
    rules(diffOf('src/features/chat/photo/pick.ts', ["requireNativeModule('ExponentImagePicker');"])),
    [],
  );
});

test('flags token in console.log', () => {
  assert.deepEqual(rules(diffOf('src/a.ts', ['console.log("t", token);'])), ['log-sensitive']);
  assert.deepEqual(rules(diffOf('src/a.ts', ['Sentry.captureMessage(user.email);'])), ['log-sensitive']);
  assert.deepEqual(rules(diffOf('src/a.ts', ['console.warn(signedUrl)'])), ['log-sensitive']);
  assert.deepEqual(rules(diffOf('src/a.ts', ['console.log("hello");', 'const token = 1;'])), []);
});

test('flags requirements.md change', () => {
  const f = scanDiff(diffOf('docs/specs/care/requirements.md', ['- 기준']));
  assert.deepEqual(
    f.map((x) => [x.rule, x.file]),
    [['protected-doc', 'docs/specs/care/requirements.md']],
  );
  assert.deepEqual(rules(diffOf('docs/specs/care/design.md', ['x'])), []);
});

test('flags protected doc deletion once', () => {
  const del = [
    'diff --git a/docs/SECURITY.md b/docs/SECURITY.md',
    'deleted file mode 100644',
    '--- a/docs/SECURITY.md',
    '+++ /dev/null',
    '@@ -1,1 +0,0 @@',
    '-x',
    '',
  ].join('\n');
  assert.deepEqual(rules(del), ['protected-doc']);
});

test('scanDiff handles CRLF diff and line numbers across hunks', () => {
  const diff = [
    'diff --git a/a.sql b/a.sql',
    '--- a/a.sql',
    '+++ b/a.sql',
    '@@ -1,0 +5,2 @@',
    '+select 1;',
    '+drop policy p on x;',
    '@@ -20 +30 @@',
    '-old',
    '+alter table x disable row level security;',
    '',
  ].join('\r\n');
  assert.deepEqual(
    scanDiff(diff).map((f) => [f.rule, f.line]),
    [
      ['sql-drop-policy', 6],
      ['sql-disable-rls', 30],
    ],
  );
});

test('constants match design', () => {
  assert.equal(PROTECTED_DOCS.length, 5);
  assert.ok(PROTECTED_DOCS.some((re) => re.test('docs/product/PRD.md')));
  assert.ok(GALLERY_ALLOW.some((re) => re.test('src/features/chat/photo/x.ts')));
});

test('newDependencies returns added runtime deps only', () => {
  const base = { dependencies: { a: '1' }, devDependencies: {} };
  const head = { dependencies: { a: '2', b: '1' }, devDependencies: { c: '1' } };
  assert.deepEqual(newDependencies(base, head), ['b']);
  assert.deepEqual(newDependencies({}, { dependencies: { z: '1' } }), ['z']);
  assert.deepEqual(newDependencies(base, { devDependencies: { c: '1' } }), []);
});

// --- CLI ---
function gitIn(dir) {
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  return git;
}

function repo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'risk-'));
  const git = gitIn(dir);
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { a: '1' } }));
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', 'work');
  for (const [p, c] of Object.entries(files)) writeFileSync(join(dir, p), c);
  git('add', '.');
  git('commit', '-q', '-m', 'work');
  return dir;
}

function cli(argv, dir) {
  const io = { out: '', err: '' };
  const code = main([...argv, '--root', dir], { out: (s) => (io.out += s), err: (s) => (io.err += s) });
  return { code, ...io };
}

test('cli exits 0 when nothing risky', (t) => {
  const dir = repo({ 'a.txt': 'hi\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(cli(['--base', 'main'], dir).code, 0);
});

test('cli exits 3 and lists reasons, including new dependency', (t) => {
  const dir = repo({
    'm.sql': 'alter table x disable row level security;\n',
    'package.json': JSON.stringify({ dependencies: { a: '1', evil: '1' } }),
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const r = cli(['--base', 'main'], dir);
  assert.equal(r.code, 3);
  assert.match(r.out, /sql-disable-rls/);
  assert.match(r.out, /new-dependency.*evil/);
  const j = cli(['--base', 'main', '--json'], dir);
  assert.equal(j.code, 3);
  assert.deepEqual(
    JSON.parse(j.out)
      .map((f) => f.rule)
      .sort(),
    ['new-dependency', 'sql-disable-rls'],
  );
});

test('cli fails closed (1) on unknown base, 2 on bad args', (t) => {
  const dir = repo({ 'a.txt': 'hi\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bad = cli(['--base', 'no-such-ref'], dir);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /git diff .*실패/);
  assert.equal(cli([], dir).code, 2);
  assert.equal(cli(['--base', 'main', '--x'], dir).code, 2);
});

test('cli treats missing base package.json as empty', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'risk-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = gitIn(dir);
  writeFileSync(join(dir, 'a.txt'), 'x');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { n: '1' } }));
  git('add', '.');
  git('commit', '-q', '-m', 'pkg');
  const r = cli(['--base', 'HEAD~1'], dir);
  assert.equal(r.code, 3);
  assert.match(r.out, /new-dependency.*n/);
});

test('log-sensitive applies in supabase/functions but service_role does not', () => {
  const d = diffOf('supabase/functions/x.ts', [
    'console.log(token);',
    "const k = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');",
  ]);
  assert.deepEqual(rules(d), ['log-sensitive']);
});

test('added line starting with +++ b/ inside a hunk is not a file header', () => {
  const diff = [
    'diff --git a/a.md b/a.md',
    '--- a/a.md',
    '+++ b/a.md',
    '@@ -0,0 +1,2 @@',
    '++ b/docs/SECURITY.md',
    '+drop policy p on x;',
    '',
  ].join('\n');
  assert.deepEqual(rules(diff), []);
  const sql = diffOf('a.sql', ['++ b/src/x.ts', 'drop policy p on x;']);
  assert.deepEqual(
    scanDiff(sql).map((f) => [f.rule, f.file]),
    [['sql-drop-policy', 'a.sql']],
  );
});

function commitAll(dir, msg) {
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('add', '-A');
  git('commit', '-q', '-m', msg);
}

test('cli flags a protected doc that was renamed away', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'risk-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = gitIn(dir);
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs/SECURITY.md'), '# 보안\n내용 하나\n내용 둘\n내용 셋\n');
  commitAll(dir, 'base');
  git('checkout', '-q', '-b', 'work');
  git('mv', 'docs/SECURITY.md', 'docs/moved.md');
  commitAll(dir, 'rename');
  const r = cli(['--base', 'main'], dir);
  assert.equal(r.code, 3);
  assert.match(r.out, /protected-doc\] docs\/SECURITY\.md/);
});

test('cli ignores user diff.noprefix and diff.mnemonicPrefix settings', (t) => {
  const dir = repo({ 'm.sql': 'drop policy p on x;\n' });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  spawnSync('git', ['config', 'diff.noprefix', 'true'], { cwd: dir });
  const r = cli(['--base', 'main'], dir);
  assert.equal(r.code, 3);
  assert.match(r.out, /sql-drop-policy/);
});

test('cli compares package.json against merge-base, not base tip', (t) => {
  const dir = repo({ 'package.json': JSON.stringify({ dependencies: { a: '1', w: '1' } }) });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('checkout', '-q', 'main');
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { a: '1', w: '1' } }));
  commitAll(dir, 'main adds w');
  git('checkout', '-q', 'work');
  const r = cli(['--base', 'main'], dir);
  assert.equal(r.code, 3);
  assert.match(r.out, /new-dependency.*w/);
});

test('flags create table in sql (RLS 전수 테스트 보류 중 임시 장치)', () => {
  assert.deepEqual(rules(diffOf('supabase/migrations/3.sql', ['CREATE TABLE public.x (id int);'])), [
    'sql-create-table',
  ]);
  assert.deepEqual(rules(diffOf('a.sql', ['  create  table if not exists y (id int);'])), ['sql-create-table']);
  assert.deepEqual(rules(diffOf('a.sql', [], ['create table z (id int);'])), []);
  assert.deepEqual(rules(diffOf('src/a.ts', ['// create table x'])), []);
});

test('flags gate row marked 완료 in plan files only', () => {
  const plan = 'docs/superpowers/plans/2026-11-23-m1-core-loop.md';
  const f = scanDiff(diffOf(plan, ['| M1-T3-S1 | M1 | 완료 | | | |'], ['| M1-T3-S1 | M1 | 남음 | M2 | x | #4 |']));
  assert.deepEqual(
    f.map((x) => [x.rule, x.file, x.line]),
    [['gate-marked-done', plan, 10]],
  );
  assert.deepEqual(rules(diffOf(plan, ['| `M1-T18` | M1 | `완료` | | | |'])), ['gate-marked-done']);
  assert.deepEqual(rules(diffOf(plan, ['| M1-T3-S1 | M1 | 남음 | M2 | x | #4 |'])), []);
  assert.deepEqual(rules(diffOf(plan, [], ['| M1-T3-S1 | M1 | 완료 | | | |'])), []);
  assert.deepEqual(rules(diffOf('docs/other.md', ['| M1-T3-S1 | M1 | 완료 | | | |'])), []);
});

test('gate-marked-done reads cells with plain() (bold, italic, code variants)', () => {
  const plan = 'docs/superpowers/plans/2026-11-23-m5-launch.md';
  for (const row of [
    '| M5-T10-S2 | M5 | **완료** | | | |',
    '| M5-T10-S2 | M5 | _완료_ | | | |',
    '| **M5-T10-S2** | M5 | 완료 | | | |',
    '|`M5-T10`|M5|`완료`|||',
    '  | M5-T10-S2 |  M5  |  ** 완료 **  | x | y | #3 |',
  ]) {
    assert.deepEqual(rules(diffOf(plan, [row])), ['gate-marked-done'], row);
  }
  for (const row of [
    '| M5-T10-S2 | M5 | 남음 | | | #3 |',
    '| 위험 | M5 | 완료 | | | |',
    '| M5-T10-S2 | 완료 | 남음 | | | |',
    '| M5-T10-S2 | M5 | 완료 아님 | | | |',
  ]) {
    assert.deepEqual(rules(diffOf(plan, [row])), [], row);
  }
});

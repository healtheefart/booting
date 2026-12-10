#!/usr/bin/env node
// PR diff(추가된 줄)에서 사람 확인이 필요한 위험 변경을 찾는다. Node 내장만 쓴다.
// 사용: node scripts/harness/risk-scan.mjs --base <ref> [--json] [--root <경로>]
// 종료: 0 탐지 없음, 3 탐지 있음(사람 확인), 1 조회 실패(닫힌 쪽), 2 인자 오류.
// 탐지는 문자열 기반이라 오탐을 허용한다(사람이 본다).
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { run } from './lib/exec.mjs';
import { plain } from './lib/md.mjs';

export const PROTECTED_DOCS = [
  /^docs\/specs\/[^/]+\/requirements\.md$/,
  /^docs\/design-docs\/core-beliefs\.md$/,
  /^docs\/product\/PRD\.md$/,
  /^docs\/SECURITY\.md$/,
  /^docs\/QUALITY\.md$/,
];

/** 갤러리 선택을 허용하는 경로(M5 채팅 사진). 사진 고르기(expo-image-picker)만 허용한다. */
export const GALLERY_ALLOW = [/^src\/features\/chat\/photo\//];
/** 허용 경로에서도 막는 모듈: 파일 고르기, 사진 앱 읽기(lint도 모든 코드에서 막는다, #133·#143). */
const GALLERY_NEVER = /expo-document-picker|expo-media-library|ExpoDocumentPicker|ExpoMediaLibrary|pickFileAsync/;
/** 갤러리 금지가 되는지 확인하는 lint 규칙 테스트. 금지 모듈 이름을 문자열로 담는다(#143). */
export const GALLERY_RULE_TESTS = [/^scripts\/lint-rules\.test\.ts$/];

const SQL_RULES = [
  ['sql-disable-rls', /\bdisable\s+row\s+level\s+security\b/i, 'RLS를 끕니다'],
  ['sql-drop-policy', /\bdrop\s+policy\b/i, '정책을 지웁니다'],
  ['sql-true-policy', /\b(?:using|with\s+check)\s*\(\s*true\s*\)/i, '조건 없이 모두 허용하는 정책입니다'],
  ['sql-grant-anon', /\bgrant\b[^;]*\bto\b[^;]*\banon\b/i, 'anon 역할에 권한을 줍니다'],
  ['storage-public-bucket', /storage\.buckets.*\btrue\b|\bpublic\s*=\s*true\b/i, 'Storage 버킷을 공개합니다'],
  ['sql-alter-policy', /\balter\s+policy\b/i, '기존 정책을 바꿉니다(조건을 넓히는지 확인)'],
  // RLS 전수 테스트가 보류인 동안의 임시 장치: 새 테이블은 사람이 RLS를 확인한다.
  ['sql-create-table', /\bcreate\s+table\b/i, '새 테이블을 만듭니다(RLS를 켜고 정책이 있는지 사람이 확인)'],
];

const CODE_RULES = [
  ['app-service-role', /service_role|sb_secret_|SUPABASE_SERVICE_ROLE/, '비밀 키(service_role)가 앱 코드에 있습니다'],
  [
    'app-gallery-picker',
    // 목록은 eslint.config.js의 GALLERY_MODULES·네이티브 모듈 이름·pickFileAsync와 맞춘다(risk-scan.test.mjs가 확인, #143).
    /launchImageLibraryAsync|pickFileAsync|expo-image-picker|expo-document-picker|expo-media-library|ExponentImagePicker|ExpoDocumentPicker|ExpoMediaLibrary/,
    '갤러리 선택은 허용하지 않습니다(core-beliefs 3)',
  ],
];

const LOG_CALL = /console\.(?:log|info|warn|error)|Sentry\./;
const SENSITIVE = /email|token|signedUrl/i;

const isSql = (f) => /\.sql$/i.test(f);
const isPlan = (f) => /^docs\/superpowers\/plans\/[^/]+\.md$/.test(f);
/** `## HUMAN-GATE 상태` 표에서 상태 칸이 완료인 게이트 행(첫 칸이 게이트 ID). */
/** 표 행을 칸으로 나눠 plain() 한 값(`\|`는 칸 구분이 아님). 표 행이 아니면 null. */
function rowCells(line) {
  const t = line.trim();
  if (!t.startsWith('|')) return null;
  return t
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => plain(c.replace(/\\\|/g, '|')));
}
const GATE_ID = /^M\d+-T\d+(?:-S\d+)?$/;
/** 게이트 상태 표(ID | 단계 | 상태 | …)의 행인데 첫 칸이 게이트 ID이고 상태 칸이 `완료`. */
const isGateDoneRow = (line) => {
  const cells = rowCells(line);
  return !!cells && GATE_ID.test(cells[0] ?? '') && (cells[2] ?? '') === '완료';
};
/** service_role을 쓰는 게 정상인 Edge Function 경로(다른 규칙은 그대로 적용). */
const EDGE_FUNCTION = /^supabase\/functions\//;
/** 앱 코드 규칙을 적용하지 않는 경로: 하네스 스크립트(탐지 문자열을 담는다), 문서. */
const isCode = (f) => !isSql(f) && !/\.md$/i.test(f) && !/^(?:docs|scripts\/harness)\//.test(f);

/** 통합 diff에서 추가된 줄만 보고 위험 변경을 찾는다. */
export function scanDiff(diff) {
  const findings = [];
  const add = (rule, file, line, reason) => findings.push({ rule, file, line, reason });
  let file = null;
  let inHunk = false;
  let line = 0;
  let sqlAdded = []; // 현재 .sql 파일에서 추가된 {line, text}

  const flushSql = () => {
    if (file && sqlAdded.length) {
      const text = sqlAdded.map((a) => a.text).join('\n');
      for (const i of definerWithoutSearchPath(text)) {
        add(
          'sql-definer-no-search-path',
          file,
          sqlAdded[i - 1].line,
          'security definer 함수에 set search_path가 없습니다',
        );
      }
    }
    sqlAdded = [];
  };

  for (const raw of diff.split(/\r?\n/)) {
    const header = /^diff --git a\/.+ b\/(.+)$/.exec(raw);
    if (header) {
      flushSql();
      file = header[1];
      inHunk = false;
      if (PROTECTED_DOCS.some((re) => re.test(file))) add('protected-doc', file, 0, '보호 문서가 바뀌었습니다');
      continue;
    }
    if (!inHunk) {
      const plus = /^\+\+\+ b\/(.+)$/.exec(raw);
      if (plus) file = plus[1];
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      inHunk = true;
      line = Number(hunk[1]);
      continue;
    }
    if (!inHunk || !file || !raw.startsWith('+')) continue;
    const text = raw.slice(1);
    const n = line++;
    if (isPlan(file)) {
      if (isGateDoneRow(text)) {
        add('gate-marked-done', file, n, 'HUMAN-GATE 행을 완료로 바꿨습니다(사람이 게이트 이슈가 닫혔는지 확인)');
      }
    } else if (isSql(file)) {
      sqlAdded.push({ line: n, text });
      for (const [rule, re, reason] of SQL_RULES) if (re.test(text)) add(rule, file, n, reason);
    } else if (isCode(file)) {
      for (const [rule, re, reason] of CODE_RULES) {
        if (!re.test(text)) continue;
        if (rule === 'app-service-role' && EDGE_FUNCTION.test(file)) continue;
        if (rule === 'app-gallery-picker') {
          if (GALLERY_RULE_TESTS.some((a) => a.test(file))) continue;
          if (GALLERY_ALLOW.some((a) => a.test(file)) && !GALLERY_NEVER.test(text)) continue;
        }
        add(rule, file, n, reason);
      }
      if (LOG_CALL.test(text) && SENSITIVE.test(text))
        add('log-sensitive', file, n, '로그에 email·token·signedUrl이 들어갈 수 있습니다');
    }
  }
  flushSql();
  return findings;
}

/** `create [or replace] function` 문 가운데 security definer이고 set search_path가 없는 문의 시작 줄(1부터). */
export function definerWithoutSearchPath(sql) {
  const lines = [];
  const starts = [...sql.matchAll(/\bcreate\s+(?:or\s+replace\s+)?function\b/gi)];
  for (const m of starts) {
    const rest = sql.slice(m.index);
    const semi = rest.indexOf(';');
    const quote = /\$[A-Za-z_]*\$/.exec(rest);
    let end;
    if (quote && (semi < 0 || quote.index < semi)) {
      const close = rest.indexOf(quote[0], quote.index + quote[0].length);
      const after = close < 0 ? -1 : rest.indexOf(';', close);
      end = close < 0 || after < 0 ? rest.length : after;
    } else {
      end = semi < 0 ? rest.length : semi;
    }
    const stmt = rest.slice(0, end);
    if (/\bsecurity\s+definer\b/i.test(stmt) && !/\bset\s+search_path\b/i.test(stmt)) {
      lines.push(sql.slice(0, m.index).split('\n').length);
    }
  }
  return lines;
}

/** head의 dependencies에만 있는 이름. */
export function newDependencies(basePkg, headPkg) {
  const before = basePkg?.dependencies ?? {};
  return Object.keys(headPkg?.dependencies ?? {}).filter((n) => !(n in before));
}

function parseArgs(argv) {
  const o = { base: null, json: false, root: process.cwd() };
  const value = (i, flag) => {
    const v = argv[i];
    if (v === undefined || v.startsWith('-')) throw new Error(`${flag} 값이 없습니다`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--base') o.base = value(++i, a);
    else if (a === '--root') o.root = resolve(value(++i, a));
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (!o.base) throw new Error('--base <ref>가 필요합니다');
  return o;
}

const defaultDeps = {
  runner: run,
  out: (s) => process.stdout.write(s),
  err: (s) => process.stderr.write(s),
};

/** CLI 본체. 종료 코드를 돌려준다. */
export function main(argv = process.argv.slice(2), deps = {}) {
  const { runner, out, err } = { ...defaultDeps, ...deps };
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    err(`${e.message}\n`);
    return 2;
  }
  try {
    const d = runner(
      'git',
      [
        '-c',
        'core.quotepath=false',
        'diff',
        '--unified=0',
        '--no-color',
        '--no-renames',
        '--src-prefix=a/',
        '--dst-prefix=b/',
        `${opts.base}...HEAD`,
      ],
      { cwd: opts.root },
    );
    if (d.status !== 0) {
      throw new Error(`git diff ${opts.base}...HEAD 실패: ${(d.stderr || '').trim().split(/\r?\n/)[0]}`);
    }
    const findings = scanDiff(d.stdout);

    // diff와 같은 기준: merge-base의 package.json vs HEAD의 package.json(없으면 빈 객체). merge-base 실패는 닫힌 쪽.
    const mb = runner('git', ['merge-base', opts.base, 'HEAD'], { cwd: opts.root });
    const mbSha = (mb.stdout || '').trim();
    if (mb.status !== 0 || !mbSha) {
      throw new Error(`git merge-base ${opts.base} HEAD 실패: ${(mb.stderr || '').trim().split(/\r?\n/)[0]}`);
    }
    const pkgAt = (rev) => {
      const r = runner('git', ['show', `${rev}:package.json`], { cwd: opts.root });
      return r.status === 0 ? JSON.parse(r.stdout) : {};
    };
    const basePkg = pkgAt(mbSha);
    const headPkg = pkgAt('HEAD');
    for (const name of newDependencies(basePkg, headPkg)) {
      findings.push({ rule: 'new-dependency', file: 'package.json', line: 0, reason: `새 런타임 의존성: ${name}` });
    }

    if (opts.json) out(`${JSON.stringify(findings, null, 2)}\n`);
    else for (const f of findings) out(`[${f.rule}] ${f.file}:${f.line} ${f.reason}\n`);
    return findings.length ? 3 : 0;
  } catch (e) {
    err(`risk-scan 실패: ${e.message}\n`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main();

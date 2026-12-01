/**
 * @jest-environment node
 */
// docs/SECURITY.md "키와 비밀" 절에 Edge Function 시크릿 이름이 빠지지 않았는지 본다(#191).
// 값이 아니라 이름만 적는다. 새 시크릿을 쓰면 문서를 같이 고친다.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const doc = read('docs/SECURITY.md');

/** "## 키와 비밀"부터 다음 "## " 제목 전까지 */
function keySection(md: string): string {
  const start = md.indexOf('## 키와 비밀');
  if (start < 0) return '';
  const next = md.indexOf('\n## ', start + 1);
  return next < 0 ? md.slice(start) : md.slice(start, next);
}

/** Supabase가 Edge Function에 기본으로 주는 이름. 문서 목록 대상이 아니다. */
const PLATFORM_PROVIDED = new Set([
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
  'SUPABASE_DB_URL',
]);

/** supabase/functions 아래 .ts(테스트 제외)에서 Deno.env.get('X')의 X를 모은다. */
function envNamesInFunctions(): string[] {
  const dir = path.join(ROOT, 'supabase', 'functions');
  const names = new Set<string>();
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts') && !e.name.endsWith('.test.ts')) {
        for (const m of fs.readFileSync(p, 'utf8').matchAll(/Deno\.env\.get\(\s*['"]([A-Z0-9_]+)['"]/g))
          names.add(m[1]!);
      }
    }
  };
  walk(dir);
  return [...names].filter((n) => !PLATFORM_PROVIDED.has(n)).sort();
}

/** 아직 구현 전인 M5 함수(계정 삭제의 Apple·카카오 연결 끊기, 신고 운영자 알림)가 쓸 이름(#191) */
const PLANNED_SECRETS = [
  'APPLE_TEAM_ID',
  'APPLE_KEY_ID',
  'APPLE_PRIVATE_KEY',
  'APPLE_CLIENT_ID',
  'KAKAO_ADMIN_KEY',
  'NOTIFY_OPERATOR_SECRET',
  'OPERATOR_USER_ID',
];

describe('SECURITY.md 키와 비밀', () => {
  const section = keySection(doc);

  it('키와 비밀 절이 있다', () => {
    expect(section).not.toBe('');
  });

  it('Edge Function 코드가 읽는 시크릿을 찾는다', () => {
    expect(envNamesInFunctions()).toEqual(expect.arrayContaining(['SEND_PUSH_SECRET', 'PURGE_STORAGE_SECRET']));
  });

  it.each([...new Set([...envNamesInFunctions(), ...PLANNED_SECRETS])])('%s 이름이 적혀 있다', (name) => {
    expect(section).toContain(`\`${name}\``);
  });

  it('이 시크릿들을 앱에 넣지 않는다고 적혀 있다', () => {
    expect(section).toMatch(/앱에 (넣지|두지) 않는다/);
  });
});

/**
 * @jest-environment node
 */
// docs/SECURITY.md "키와 비밀" 절에 Edge Function 시크릿 이름이 빠지지 않았는지 본다(#191).
// 값이 아니라 이름만 적는다. 새 시크릿을 쓰면 이 목록과 문서를 같이 고친다.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const doc = fs.readFileSync(path.join(ROOT, 'docs', 'SECURITY.md'), 'utf8').replace(/\r\n/g, '\n');

/** "## 키와 비밀"부터 다음 "## " 제목 전까지 */
function keySection(md: string): string {
  const start = md.indexOf('## 키와 비밀');
  if (start < 0) return '';
  const next = md.indexOf('\n## ', start + 1);
  return next < 0 ? md.slice(start) : md.slice(start, next);
}

const SERVER_ONLY_SECRETS = [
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

  it.each(SERVER_ONLY_SECRETS)('%s 이름이 서버 전용 시크릿으로 적혀 있다', (name) => {
    expect(section).toContain(`\`${name}\``);
  });

  it('이 시크릿들을 앱에 두지 않는다고 적혀 있다', () => {
    expect(section).toMatch(/앱에 (넣지|두지) 않는다/);
  });
});

// 챌린지 아이콘 허용 목록(CHL-R14)을 만든다.
// 실행: npx ts-node --transpile-only -O '{"module":"commonjs","rootDir":"."}' scripts/build-emoji-allowlist.ts
//
// 근거 데이터: dev 의존성 `unicode-emoji-json`(data-by-emoji.json, Unicode emoji-test.txt에서 만든 목록).
//   - 각 항목에 `emoji_version`이 있고, 피부색 변형은 들어 있지 않다(기본형만).
// 범위는 Emoji 11.0 이하다(ADR-0014). 이모지 고르기 화면(`rn-emoji-keyboard` 1.7.0) 기본 데이터가 11.0까지라서
// 고를 수 있는 것과 저장할 수 있는 것을 맞췄다. 두 목록이 같은지는 emoji.test.ts에서 확인한다.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const MAX_EMOJI_VERSION = '11.0';

const SKIN_TONE = /[\u{1F3FB}-\u{1F3FF}]/u;

export function compareVersion(a: string, b: string): number {
  const [aMajor = 0, aMinor = 0] = a.split('.').map(Number);
  const [bMajor = 0, bMinor = 0] = b.split('.').map(Number);
  return aMajor - bMajor || aMinor - bMinor;
}

export function selectAllowedEmojis(data: Record<string, { emoji_version: string }>, maxVersion: string): string[] {
  return Object.entries(data)
    .filter(([emoji, d]) => compareVersion(d.emoji_version, maxVersion) <= 0 && !SKIN_TONE.test(emoji))
    .map(([emoji]) => emoji);
}

function main(): void {
  const data: Record<string, { emoji_version: string }> = require('unicode-emoji-json/data-by-emoji.json');
  const { version } = require('unicode-emoji-json/package.json') as { version: string };
  const list = selectAllowedEmojis(data, MAX_EMOJI_VERSION);
  const out = [
    '// 자동 생성 파일이다. 직접 고치지 말고 scripts/build-emoji-allowlist.ts를 다시 실행한다.',
    `// 근거: unicode-emoji-json@${version}, Emoji ${MAX_EMOJI_VERSION} 이하, 피부색 변형 제외. ${list.length}개.`,
    '/* prettier-ignore */',
    'export const EMOJI_ALLOWLIST: readonly string[] = [',
    ...list.map((e) => `  ${JSON.stringify(e)},`),
    '];',
    '',
  ].join('\n');
  writeFileSync(join(__dirname, '..', 'src', 'features', 'challenges', 'emoji-allowlist.ts'), out);
  console.log(`emoji-allowlist.ts: ${list.length}개`);
}

if (require.main === module) main();

/**
 * @jest-environment node
 */
// 작업자 폴더에 줄바꿈만 다른 변경이 남지 않게, 저장소의 텍스트 파일 줄바꿈 규칙을 본다(#165).
// core.autocrlf=true인 Windows 체크아웃에서도 텍스트 파일은 LF로 꺼내져야, 편집 도구·포맷터가 LF로 다시 써도 변경으로 잡히지 않는다.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const git = (...args: string[]): string => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

// `git ls-files --eol` 한 줄: "i/lf    w/lf    attr/text=auto eol=lf \tpath"
const entries = git('ls-files', '--eol')
  .split('\n')
  .filter(Boolean)
  .map((line) => {
    const [meta = '', file = ''] = line.split('\t');
    const [index = '', , ...attr] = meta.trim().split(/\s+/);
    return { index, attr: attr.join(' '), file };
  });

describe('텍스트 파일 줄바꿈 규칙(#165)', () => {
  it('추적하는 텍스트 파일은 모두 eol=lf 속성을 가진다', () => {
    const missing = entries.filter((e) => e.index !== 'i/-text' && !/eol=lf/.test(e.attr)).map((e) => e.file);
    expect(missing).toEqual([]);
  });

  it('저장소에 CRLF로 들어간 텍스트 파일이 없다', () => {
    const crlf = entries.filter((e) => e.index === 'i/crlf' || e.index === 'i/mixed').map((e) => e.file);
    expect(crlf).toEqual([]);
  });

  it('이진 파일(그림·글꼴)은 텍스트로 바뀌지 않는다', () => {
    const binaries = entries.filter((e) => /\.(png|ttf)$/.test(e.file));
    expect(binaries.length).toBeGreaterThan(0);
    expect(binaries.filter((e) => e.index !== 'i/-text').map((e) => e.file)).toEqual([]);
  });
});

/**
 * @jest-environment node
 */
// CI가 커밋 훅과 같은 품질 검사를 돌리는지 본다(QUALITY-1). 워크플로와 verify.mjs를 텍스트로 읽는다.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

const ci = read('.github/workflows/ci.yml');
const verify = read('scripts/harness/verify.mjs');

describe('CI가 커밋 훅과 같은 검사를 돌린다', () => {
  it('QUALITY-1: ci.yml이 npm run verify를 부른다', () => {
    expect(ci).toContain('npm run verify');
  });

  it('QUALITY-1: verify.mjs 전체 모드가 lint를 부른다', () => {
    expect(verify).toContain("npmRun('lint', 'lint')");
  });

  it('QUALITY-1: verify.mjs 전체 모드가 typecheck를 부른다', () => {
    expect(verify).toContain("npmRun('typecheck', 'typecheck')");
  });

  it('QUALITY-1: verify.mjs 전체 모드가 jest를 npx jest로 부른다', () => {
    expect(verify).toContain("cmd: 'npx', args: ['jest', '--ci', '--coverage']");
  });

  it('QUALITY-1: verify.mjs 전체 모드가 test:db를 부른다', () => {
    expect(verify).toContain("npmRun('test:db', 'test:db', ['--', '--ci'])");
  });

  it('QUALITY-1: ci.yml에 --no-verify가 없다', () => {
    expect(ci).not.toContain('--no-verify');
  });

  it('QUALITY-1: ci.yml에 continue-on-error: true가 없다', () => {
    expect(ci).not.toContain('continue-on-error: true');
  });
});

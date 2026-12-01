import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 디자인 결정 문서에 실제 그룹 입력값이 새지 않게 한다(M6-T2 보안 검토, SECURITY.md "입력값은 그룹 안에서만").
// 리뷰·캡처에서 옮긴 예시는 자리 표시(`₩N`, `N%`, "그룹 이름")로만 쓰고 실제 금액이나 캡처 이미지는 넣지 않는다.

const ROOT = join(__dirname, '..');
const DOCS = ['MOBILE-DESIGN.md', 'docs/design-docs/decisions/ADR-0031-design-system.md'];

/** 실제 금액(₩ 뒤 숫자, 숫자+원)과 이미지(마크다운 이미지, img 태그)를 찾는다. */
function leakedValues(text: string): string[] {
  const patterns = [/₩\s*\d[\d,]*/g, /\d[\d,]*\s*원/g, /!\[[^\]]*\]\([^)]*\)/g, /<img\b[^>]*>/gi];
  return patterns.flatMap((p) => text.match(p) ?? []);
}

describe('디자인 문서 자리 표시', () => {
  test('보안: 검사는 실제 금액과 캡처 이미지를 잡고 자리 표시는 통과시킴', () => {
    expect(leakedValues('₩12,000 남았어요')).toEqual(['₩12,000']);
    expect(leakedValues('3,000원 썼어요')).toEqual(['3,000원']);
    expect(leakedValues('![캡처](shot.png) <img src="a.png">')).toHaveLength(2);
    expect(leakedValues('"그룹 이름", "₩N 남았어요", "N% 채웠어요"')).toEqual([]);
  });

  test.each(DOCS)('보안: %s에는 실제 금액·캡처 이미지 없이 자리 표시만 있음', (path) => {
    expect(leakedValues(readFileSync(join(ROOT, path), 'utf8'))).toEqual([]);
  });
});

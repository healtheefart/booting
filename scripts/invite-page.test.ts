import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type FakeEl = { textContent: string; href: string; hidden: boolean };
type FakeDoc = { getElementById: (id: string) => FakeEl | null; els: Record<string, FakeEl> };

// eslint-disable-next-line @typescript-eslint/no-require-imports
const invite = require('../web/assets/invite.js') as {
  parseCode: (pathname: string) => string | null;
  render: (doc: FakeDoc, pathname: string, ua: string, stores: { ios: string; android: string }) => void;
};

function fakeDoc(): FakeDoc {
  const els: Record<string, FakeEl> = {};
  for (const id of ['open-app', 'store', 'message']) els[id] = { textContent: '', href: '', hidden: true };
  return { els, getElementById: (id) => els[id] ?? null };
}

const CODE = 'aB3dE5fG7hJ9';
const STORES = { ios: 'https://apps.example/ios', android: 'https://play.example/android' };

describe('invite.js', () => {
  it('GRP-R19: 초대 페이지는 12자 영숫자가 아닌 code를 버림', () => {
    expect(invite.parseCode(`/invite/${CODE}`)).toBe(CODE);
    expect(invite.parseCode(`/invite/${CODE}/`)).toBe(CODE);
    for (const bad of [
      '/invite/short',
      `/invite/${CODE}x`,
      '/invite/aB3dE5fG7h-9',
      '/invite/<script>alert(1)</script>',
      `/invite/${CODE}%0d%0a`,
      '/invite/',
      `/x/invite/${CODE}`,
      '',
    ]) {
      expect(invite.parseCode(bad)).toBeNull();
    }
    const doc = fakeDoc();
    invite.render(doc, '/invite/%3Cimg%20src=x%3E', 'iPhone', STORES);
    expect(doc.els['open-app']?.href).toBe('');
    expect(doc.els['open-app']?.hidden).toBe(true);
    expect(doc.els['message']?.hidden).toBe(false);
  });

  it('GRP-R19: 올바른 code면 앱 열기 링크와 기기별 스토어 링크를 쓴다', () => {
    const ios = fakeDoc();
    invite.render(ios, `/invite/${CODE}`, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', STORES);
    expect(ios.els['open-app']?.href).toBe(`booting://invite/${CODE}`);
    expect(ios.els['store']?.href).toBe(STORES.ios);
    const and = fakeDoc();
    invite.render(and, `/invite/${CODE}`, 'Mozilla/5.0 (Linux; Android 14)', STORES);
    expect(and.els['store']?.href).toBe(STORES.android);
  });

  it('GRP-R19: 페이지 스크립트는 innerHTML·document.write·eval을 쓰지 않는다', () => {
    const js = readFileSync(join(__dirname, '..', 'web', 'assets', 'invite.js'), 'utf8');
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
    const html = readFileSync(join(__dirname, '..', 'web', 'invite', 'index.html'), 'utf8');
    expect(html).not.toMatch(/<script[^>]+src=["']https?:/);
    expect(html).toContain('<script src="/assets/invite.js"');
  });

  it('GRP-R19: /invite/ 아래 모든 경로는 /invite/로 재작성되고 페이지 스크립트는 /invite/ 밖에 있음(#156)', () => {
    const web = join(__dirname, '..', 'web');
    const rules = readFileSync(join(web, '_redirects'), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => l.split(/\s+/));
    expect(rules).toContainEqual(['/invite/*', '/invite/', '200']);
    // Pages는 /invite/index.html을 /invite/로 308 넘겨 재작성을 무효로 만든다
    expect(rules.some((r) => r[1] === '/invite/index.html')).toBe(false);
    const html = readFileSync(join(__dirname, '..', 'web', 'invite', 'index.html'), 'utf8');
    const srcs = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map((m) => m[1] ?? '');
    expect(srcs.length).toBeGreaterThan(0);
    // 상대 경로는 /invite/<code>에서 /invite/ 아래로 풀려 다시 HTML로 재작성된다
    for (const src of srcs) expect([src, src.startsWith('/'), src.startsWith('/invite/')]).toEqual([src, true, false]);
  });

  it('GRP-R19: 초대 페이지는 숨긴 버튼을 CSS로도 가림', () => {
    const html = readFileSync(join(__dirname, '..', 'web', 'invite', 'index.html'), 'utf8');
    expect(html).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  });

  it('M6-T9: 웹 페이지 세 개는 외부 글꼴·스크립트·스타일을 불러오지 않는다', () => {
    for (const page of ['invite', 'privacy', 'terms']) {
      const html = readFileSync(join(__dirname, '..', 'web', page, 'index.html'), 'utf8');
      // 방침·약관에는 CSP 헤더가 없어 외부 리소스를 붙이면 방문자 IP가 제3자로 간다(M6-T9 보안 검토).
      expect([page, html]).not.toEqual([page, expect.stringMatching(/<link\b[^>]*href=["']?(https?:)?\/\//i)]);
      expect([page, html]).not.toEqual([page, expect.stringMatching(/<script\b[^>]*src=["']?(https?:)?\/\//i)]);
      expect([page, html]).not.toEqual([page, expect.stringMatching(/@import/i)]);
      expect([page, html]).not.toEqual([page, expect.stringMatching(/url\(\s*["']?(https?:)?\/\//i)]);
    }
  });
});

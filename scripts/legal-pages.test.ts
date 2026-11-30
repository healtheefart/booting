import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (name: string): string => readFileSync(join(__dirname, '..', 'web', name, 'index.html'), 'utf8');

describe('legal pages', () => {
  it("SOC-R9: 방침에 '영상', '음성', '1년', '만 14세', '탈퇴한 사용자', '국외 이전' 포함", () => {
    const html = read('privacy');
    for (const word of ['영상', '음성', '1년', '만 14세', '탈퇴한 사용자', '국외 이전']) {
      expect(html).toContain(word);
    }
  });

  it('SOC-R14: 방침에 신고 기록 1년 보관 후 삭제를 적음', () => {
    expect(read('privacy')).toContain('신고 기록은 신고한 날로부터 1년 동안 보관하고 그 뒤에 지워요.');
  });

  it("SOC-R9: 약관에 '신고', '24시간', '차단' 포함", () => {
    const html = read('terms');
    for (const word of ['신고', '24시간', '차단']) {
      expect(html).toContain(word);
    }
  });

  it('SOC-R9: 두 페이지에 <title>과 lang="ko"', () => {
    for (const name of ['privacy', 'terms']) {
      const html = read(name);
      expect(html).toMatch(/<title>[^<]+<\/title>/);
      expect(html).toContain('<html lang="ko">');
    }
  });
});

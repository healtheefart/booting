import { buildInviteUrl, isInviteCode, parseInviteUrl } from './deeplink';

const CODE = 'aB3dE5fG7hJ9';

describe('parseInviteUrl', () => {
  it('GRP-R5: booting://invite/{code}를 파싱한다', () => {
    expect(parseInviteUrl(`booting://invite/${CODE}`)).toBe(CODE);
  });

  it('GRP-R5: https://<도메인>/invite/{code}를 파싱한다', () => {
    expect(parseInviteUrl(`https://booting.example/invite/${CODE}`)).toBe(CODE);
    expect(parseInviteUrl(`https://www.other-domain.kr/invite/${CODE}`)).toBe(CODE);
  });

  it('GRP-R5: 끝의 / 와 쿼리·해시는 무시한다', () => {
    expect(parseInviteUrl(`booting://invite/${CODE}/`)).toBe(CODE);
    expect(parseInviteUrl(`https://booting.example/invite/${CODE}?utm=kakao#x`)).toBe(CODE);
  });

  it('GRP-R5: 잘못된 code는 null(길이, 문자)', () => {
    expect(parseInviteUrl('booting://invite/short')).toBeNull();
    expect(parseInviteUrl(`booting://invite/${CODE}X`)).toBeNull();
    expect(parseInviteUrl('booting://invite/aB3dE5fG7h-9')).toBeNull();
    expect(parseInviteUrl('booting://invite/')).toBeNull();
  });

  it('GRP-R5: 다른 스킴·경로는 null', () => {
    expect(parseInviteUrl(`http://booting.example/invite/${CODE}`)).toBeNull();
    expect(parseInviteUrl(`other://invite/${CODE}`)).toBeNull();
    expect(parseInviteUrl(`booting://group/${CODE}`)).toBeNull();
    expect(parseInviteUrl(`https://booting.example/x/invite/${CODE}`)).toBeNull();
    expect(parseInviteUrl('')).toBeNull();
  });
});

describe('isInviteCode', () => {
  it('GRP-R6: 영숫자 12자만 초대 코드로 본다', () => {
    expect(isInviteCode(CODE)).toBe(true);
    expect(isInviteCode('short')).toBe(false);
    expect(isInviteCode(`${CODE}x`)).toBe(false);
    expect(isInviteCode('aB3dE5fG7h!9')).toBe(false);
    expect(isInviteCode(undefined)).toBe(false);
  });
});

describe('buildInviteUrl', () => {
  it('GRP-R19: buildInviteUrl과 parseInviteUrl 왕복', () => {
    const url = buildInviteUrl(CODE, 'https://booting.example');
    expect(url).toBe(`https://booting.example/invite/${CODE}`);
    expect(parseInviteUrl(url)).toBe(CODE);
    expect(buildInviteUrl(CODE, 'https://booting.example/')).toBe(`https://booting.example/invite/${CODE}`);
  });

  it('GRP-R19: origin이 없거나 https가 아니면 오류, code 모양이 틀려도 오류', () => {
    expect(() => buildInviteUrl(CODE, '')).toThrow();
    expect(() => buildInviteUrl(CODE, undefined)).toThrow();
    expect(() => buildInviteUrl(CODE, 'http://booting.example')).toThrow();
    expect(() => buildInviteUrl('short', 'https://booting.example')).toThrow();
  });
});

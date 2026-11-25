// Apple이 첫 로그인 때 주는 이름을 온보딩 닉네임 기본값 한 줄로 만든다(AUTH-R12).
// 규칙: 한글이 들어 있으면 "성이름"(붙여 씀), 그 밖(라틴 문자 등)은 "이름 성"(공백 하나). 둘 다 없으면 null.
export type AppleFullName = { givenName?: string | null; familyName?: string | null } | null | undefined;

const HANGUL = /[ㄱ-ㆎ가-힣]/;

export function appleDisplayName(name: AppleFullName): string | null {
  const given = name?.givenName?.trim() ?? '';
  const family = name?.familyName?.trim() ?? '';
  if (!given && !family) return null;
  if (HANGUL.test(given) || HANGUL.test(family)) return `${family}${given}`;
  return [given, family].filter(Boolean).join(' ');
}

// 초대·정책 페이지 도메인(EXPO_PUBLIC_WEB_ORIGIN) 해석(GRP-R19, SOC-R9).
// 앱 설정(app.config.ts), 정책 링크(links.ts), 초대 링크(deeplink.ts)가 모두 이 함수 하나로 해석한다.
// https이고 호스트만 있는 값(끝 슬래시는 허용)만 받고, 경로·쿼리·조각·계정이 붙으면 null이다.
// app.config.ts가 확장자를 붙여 불러오고 Node의 타입 제거(Node 22.18+·24, eas.json에서 고정)로 읽히므로 '@/' 별칭·다른 모듈 import·enum 같은 TS 전용 문법을 쓰지 않는다.
export type WebOrigin = { origin: string; host: string };

export function parseWebOrigin(value: string | undefined): WebOrigin | null {
  const raw = value?.trim().replace(/\/+$/, '');
  if (!raw || !raw.startsWith('https://')) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !u.host || u.username || u.password) return null;
  if (u.pathname !== '/' || u.search || u.hash) return null;
  if (raw !== `https://${u.host}`) return null; // 대소문자·기본 포트 등으로 해석이 달라지는 값은 받지 않는다
  return { origin: raw, host: u.host };
}

import { parseWebOrigin } from './web-origin';

// 개인정보처리방침·이용약관 주소(SOC-R9). 도메인은 EXPO_PUBLIC_WEB_ORIGIN 하나로 쓴다.
// 도메인이 없거나 https가 아니면 null이다. 화면은 링크를 숨겨 `undefined/privacy`가 열리지 않게 한다.
export function buildPolicyUrls(origin: string | undefined): { privacy: string; terms: string } | null {
  const base = parseWebOrigin(origin)?.origin;
  if (!base) return null;
  return { privacy: `${base}/privacy`, terms: `${base}/terms` };
}

const urls = buildPolicyUrls(process.env.EXPO_PUBLIC_WEB_ORIGIN);

export const PRIVACY_URL: string | null = urls?.privacy ?? null;
export const TERMS_URL: string | null = urls?.terms ?? null;

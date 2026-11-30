import { parseWebOrigin } from './web-origin';

// 초대 링크에서 초대 코드를 꺼낸다(GRP-R5, R19).
// 앱 스킴 `booting://invite/{code}`와 웹 링크 `https://<도메인>/invite/{code}`를 받는다.
// 도메인은 아직 정하지 않아서(02-groups 미정) 호스트는 묻지 않는다. 코드는 base62 12자.

const TAIL = '\\/invite\\/([0-9A-Za-z]{12})\\/?(?:[?#].*)?$';
const APP_LINK = new RegExp(`^booting:\\/${TAIL}`);
const WEB_LINK = new RegExp(`^https:\\/\\/[^/?#]+${TAIL}`);

export function parseInviteUrl(url: string): string | null {
  const m = APP_LINK.exec(url) ?? WEB_LINK.exec(url);
  return m?.[1] ?? null;
}

/** 라우트 파라미터 등에서 받은 값이 초대 코드 모양(영숫자 12자)인지 */
export function isInviteCode(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9A-Za-z]{12}$/.test(value);
}

/**
 * 초대 웹 링크 https://<도메인>/invite/{code} 를 만든다(GRP-R19). origin 기본값은 EXPO_PUBLIC_WEB_ORIGIN.
 * origin이 없거나 https가 아니거나 code가 12자 영숫자가 아니면 오류를 던진다.
 */
export function buildInviteUrl(code: string, origin: string | undefined = process.env.EXPO_PUBLIC_WEB_ORIGIN): string {
  const base = parseWebOrigin(origin)?.origin;
  if (!base) throw new Error('invalid web origin');
  if (!isInviteCode(code)) throw new Error('invalid invite code');
  return `${base}/invite/${code}`;
}

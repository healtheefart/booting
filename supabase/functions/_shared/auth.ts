/**
 * Edge Function 호출 인증. Deno·Node 공용이라 외부 import와 런타임 전용 API를 쓰지 않는다.
 */

/**
 * `Authorization` 헤더가 정확히 `Bearer <secret>`인지 본다.
 * 길이가 달라도 끝까지 비교해 걸리는 시간으로 secret을 짐작할 수 없게 한다.
 * secret이 빈 값이면(설정 누락) 항상 false다.
 */
export function isAuthorized(header: string | null, secret: string): boolean {
  if (!secret || header === null) return false;
  const expected = `Bearer ${secret}`;
  let diff = header.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) {
    // header가 더 짧으면 charCodeAt은 NaN이고, 비트 연산에서 0으로 바뀐다(길이 차이로 이미 diff ≠ 0)
    diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

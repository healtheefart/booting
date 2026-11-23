// 같은 인가 code를 두 번 교환하지 않는다(AUTH-R2). 딥링크가 두 번 들어와도 세션은 하나다.
// 실패한 code도 다시 교환하지 않는다(인가 code는 한 번만 쓸 수 있다). 다시 로그인하면 새 code가 온다.

export function createCodeExchanger<T>(exchange: (code: string) => Promise<T>): (code: string) => Promise<T | null> {
  const seen = new Set<string>();
  return async (code: string) => {
    if (seen.has(code)) return null;
    seen.add(code);
    return exchange(code);
  };
}

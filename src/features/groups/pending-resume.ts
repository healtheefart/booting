// 로그인 전에 받아 둔 초대 코드를 로그인·온보딩 뒤에 이어 연다(GRP-R6).
// 이미 초대 화면에 있으면 그 화면이 직접 처리한다.
export function decidePendingInvite(s: {
  route: 'login' | 'onboarding' | 'tabs';
  pendingCode: string | null;
  pathname: string;
}): string | null {
  if (s.route !== 'tabs' || s.pendingCode === null) return null;
  if (s.pathname.startsWith('/invite/')) return null;
  return `/invite/${s.pendingCode}`;
}

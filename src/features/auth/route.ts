// 세션·프로필 상태로 첫 화면을 고른다(AUTH-R3, R8, R11).

export type ProfileLite = { nickname: string | null; age_confirmed_at: string | null };

export function isOnboarded(p: ProfileLite | null): boolean {
  return p !== null && p.nickname !== null && p.age_confirmed_at !== null;
}

export function resolveRoute(s: { hasSession: boolean; profile: ProfileLite | null }): 'login' | 'onboarding' | 'tabs' {
  if (!s.hasSession) return 'login';
  return isOnboarded(s.profile) ? 'tabs' : 'onboarding';
}

// 푸시 토큰 등록 판단(AUTH-R7). 기기에 저장해 둔 토큰과 지금 토큰이 다를 때만 register_push_token을 부른다.
// 바뀐 경우 이전 토큰을 p_previous_token으로 넘겨 서버에서 지운다.

export type RegistrationAction = { kind: 'none' } | { kind: 'register'; token: string; previous: string | null };

export function registrationAction(stored: string | null, current: string | null): RegistrationAction {
  if (current === null || current === stored) return { kind: 'none' };
  return { kind: 'register', token: current, previous: stored };
}

import type { QueryClient } from '@tanstack/react-query';
import { nicknameSchema } from './nickname';
import { OnboardingError, uploadAvatar, type OnboardingDeps, type OnboardingErrorCode } from './onboarding';

// 설정에서 프로필 수정(AUTH-R4, R5, #58). 온보딩과 같은 닉네임 규칙·아바타 업로드를 쓴다.
// 저장은 profiles 본인 행 update(M1 컬럼 권한: nickname, avatar_url만). complete_onboarding은
// 만 14세 확인 시각을 다시 쓰므로 부르지 않는다. 최종 판정은 DB(check 제약, RLS)가 한다.

export type ProfileEditCheck = { ok: true; nickname: string } | { ok: false; code: OnboardingErrorCode };

export function validateProfileEdit(form: { nickname: string }): ProfileEditCheck {
  const nickname = nicknameSchema.safeParse(form.nickname);
  return nickname.success ? { ok: true, nickname: nickname.data } : { ok: false, code: 'invalid_nickname' };
}

/** avatarSource가 null이면 사진은 그대로 둔다(새로 고른 사진만 올린다). */
export type ProfileEditInput = { uid: string; nickname: string; avatarSource: string | null };

export async function submitProfileEdit(deps: OnboardingDeps, input: ProfileEditInput): Promise<void> {
  const check = validateProfileEdit(input);
  if (!check.ok) throw new OnboardingError(check.code);

  const values: { nickname: string; avatar_url?: string } = { nickname: check.nickname };
  if (input.avatarSource !== null) values.avatar_url = await uploadAvatar(deps, input.uid, input.avatarSource);

  const { error } = await deps.client.from('profiles').update(values).eq('id', input.uid);
  if (error) {
    const code = typeof error === 'object' && 'code' in error ? String(error.code) : '';
    // 23514: check 제약 위반(닉네임 2~12자)
    throw new OnboardingError(code === '23514' ? 'invalid_nickname' : 'save_failed');
  }
}

/**
 * 저장 뒤 캐시 갱신. 닉네임·아바타는 내 프로필뿐 아니라 그룹 멤버 목록, 채팅, 챌린지 화면,
 * 아바타 서명 URL(같은 경로에 덮어쓰므로 낡은 URL이 남는다)에도 쓰이므로 모든 쿼리를 무효화한다.
 * 드문 동작이라 화면에 떠 있는 쿼리만 다시 읽는 비용은 작다.
 * 다시 읽기를 기다리지 않는다: 저장은 이미 끝났고, 오프라인이면 다시 읽기가 멈춰 화면이 닫히지 않는다.
 */
export function refreshAfterProfileSave(queryClient: QueryClient): void {
  void queryClient.invalidateQueries();
}

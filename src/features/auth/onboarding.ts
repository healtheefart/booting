import type { SupabaseClient } from '@supabase/supabase-js';
import { nicknameSchema } from './nickname';

// 온보딩 저장(AUTH-R3, R4, R5, R11). 앱 검증은 편의용이고 최종 판정은 DB(complete_onboarding RPC)가 한다.

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export type OnboardingErrorCode =
  'invalid_nickname' | 'age_not_confirmed' | 'avatar_too_large' | 'avatar_failed' | 'save_failed';

export class OnboardingError extends Error {
  readonly code: OnboardingErrorCode;
  constructor(code: OnboardingErrorCode) {
    super(code);
    this.name = 'OnboardingError';
    this.code = code;
  }
}

export type OnboardingForm = { nickname: string; ageConfirmed: boolean };

export type OnboardingCheck =
  { ok: true; nickname: string } | { ok: false; field: 'nickname' | 'age'; code: OnboardingErrorCode };

export function validateOnboarding(form: OnboardingForm): OnboardingCheck {
  const nickname = nicknameSchema.safeParse(form.nickname);
  if (!nickname.success) return { ok: false, field: 'nickname', code: 'invalid_nickname' };
  if (!form.ageConfirmed) return { ok: false, field: 'age', code: 'age_not_confirmed' };
  return { ok: true, nickname: nickname.data };
}

/** 스토리지 경로는 버킷 안에서 `{uid}/avatar.jpg`(본인 폴더만 쓸 수 있다) */
export const avatarPath = (uid: string): string => `${uid}/avatar.jpg`;

/** 아바타 원본: 기기에서 고른 파일(file, content, ph, assets-library)과 https 주소(소셜 사진)만 쓴다. */
export function isAllowedAvatarSource(uri: string): boolean {
  return /^(file|content|ph|assets-library):\/\//.test(uri) || /^https:\/\//.test(uri);
}

export type PreparedAvatar = { body: ArrayBuffer; size: number };

export type OnboardingDeps = {
  client: SupabaseClient;
  /** 원본을 기기에서 줄여 JPEG 바이트로 만든다 */
  prepareAvatar(uri: string): Promise<PreparedAvatar>;
};

/**
 * 아바타 원본을 기기에서 줄여 `avatars/{uid}/avatar.jpg`에 덮어쓰고 그 경로를 돌려준다(AUTH-R5).
 * 온보딩과 설정의 프로필 수정이 함께 쓴다. 실패는 `avatar_failed`, 2MB 초과는 `avatar_too_large`.
 */
export async function uploadAvatar(deps: OnboardingDeps, uid: string, source: string): Promise<string> {
  if (!isAllowedAvatarSource(source)) throw new OnboardingError('avatar_failed');
  let prepared: PreparedAvatar;
  try {
    prepared = await deps.prepareAvatar(source);
  } catch {
    throw new OnboardingError('avatar_failed');
  }
  if (prepared.size > AVATAR_MAX_BYTES) throw new OnboardingError('avatar_too_large');
  const path = avatarPath(uid);
  const { error } = await deps.client.storage
    .from('avatars')
    .upload(path, prepared.body, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new OnboardingError('avatar_failed');
  return path;
}

export type OnboardingInput = OnboardingForm & { uid: string; avatarSource: string | null };

export async function submitOnboarding(deps: OnboardingDeps, input: OnboardingInput): Promise<void> {
  const check = validateOnboarding(input);
  if (!check.ok) throw new OnboardingError(check.code);

  const avatarUrl = input.avatarSource === null ? null : await uploadAvatar(deps, input.uid, input.avatarSource);

  const { error } = await deps.client.rpc('complete_onboarding', {
    p_nickname: check.nickname,
    p_avatar_url: avatarUrl,
  });
  if (error) {
    const message = typeof error === 'object' && 'message' in error ? String(error.message) : '';
    throw new OnboardingError(message === 'invalid_nickname' ? 'invalid_nickname' : 'save_failed');
  }
}

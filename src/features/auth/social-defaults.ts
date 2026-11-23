import { z } from 'zod';

import { nicknameSchema } from './nickname';

// 소셜 프로필 기본값(AUTH-R12). auth.users.raw_user_meta_data는 외부 입력이라 zod로 좁힌다.
// 카카오: nickname / profile_image, 구글: name / picture.
const nonEmpty = z.string().trim().min(1);

const metaSchema = z.object({
  nickname: nonEmpty.optional().catch(undefined),
  name: nonEmpty.optional().catch(undefined),
  profile_image: nonEmpty.optional().catch(undefined),
  picture: nonEmpty.optional().catch(undefined),
});

export function socialDefaults(meta: unknown): { nickname: string; avatarUrl: string | null } {
  const parsed = metaSchema.safeParse(meta);
  if (!parsed.success) return { nickname: '', avatarUrl: null };
  const m = parsed.data;
  const nickname = nicknameSchema.safeParse(m.nickname ?? m.name);
  return {
    nickname: nickname.success ? nickname.data : '',
    avatarUrl: m.profile_image ?? m.picture ?? null,
  };
}

import type { PreparedAvatar } from './onboarding';

// 아바타 사진 준비(AUTH-R5). 기기 기능은 deps로 받아 순수하게 테스트한다.
export const AVATAR_SIZE = 512;
export const AVATAR_QUALITY = 0.8;

export type AvatarPrepareDeps = {
  /** 가로 `width`로 줄여 JPEG(압축 `quality`)로 저장하고 파일 uri를 돌려준다 */
  resizeToJpeg(uri: string, width: number, quality: number): Promise<string>;
  readBytes(uri: string): Promise<ArrayBuffer>;
};

export function createAvatarPreparer(deps: AvatarPrepareDeps): (uri: string) => Promise<PreparedAvatar> {
  return async (uri) => {
    const resized = await deps.resizeToJpeg(uri, AVATAR_SIZE, AVATAR_QUALITY);
    const body = await deps.readBytes(resized);
    return { body, size: body.byteLength };
  };
}

/** 앨범 선택 결과(취소·빈 결과 포함) */
export type PickerResult = { canceled: boolean; assets?: { uri: string }[] | null };

/** 취소하거나 사진이 없으면 null */
export function createAvatarPicker(launch: () => Promise<PickerResult>): () => Promise<string | null> {
  return async () => {
    const result = await launch();
    if (result.canceled) return null;
    return result.assets?.[0]?.uri ?? null;
  };
}

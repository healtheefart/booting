// 채팅 사진 1장(CHAT-R5). 크기 계산, 경로 규칙, 고르기 판단만 둔다. 기기 기능은 photo/native-picker.ts가 넘긴다.
// 버킷 값은 supabase/migrations/20261123000416_chat_images.sql과 같다.

export const CHAT_IMAGE = {
  bucket: 'chat-images',
  /** 긴 변 최대 px */
  maxLongEdge: 1600,
  /** JPEG 압축 품질 */
  quality: 0.8,
  /** 버킷 크기 상한(2MB) */
  maxBytes: 2097152,
} as const;

/** 긴 변을 max 이하로 줄인 크기. 이미 작거나 크기를 모르면 null(줄이지 않는다). */
export function fitLongEdge(
  w: number,
  h: number,
  max: number = CHAT_IMAGE.maxLongEdge,
): { width: number; height: number } | null {
  const long = Math.max(w, h);
  if (!(w > 0 && h > 0) || long <= max) return null;
  const scale = max / long;
  return w >= h ? { width: max, height: Math.round(h * scale) } : { width: Math.round(w * scale), height: max };
}

/** Storage 경로 '{group_id}/{message_id}.jpg'. messages.image_path도 같은 값이어야 한다(DB가 강제). */
export function chatImagePath(groupId: string, messageId: string): string {
  return `${groupId}/${messageId}.jpg`;
}

/** 앨범 선택 결과(취소·빈 결과 포함). 크기는 px */
export type ChatPhotoPickResult = {
  canceled: boolean;
  assets?: { uri: string; width: number; height: number }[] | null;
};

export type ChatPhotoPickerDeps = {
  /** 사진 1장 고르기(영상은 고를 수 없다) */
  launch(): Promise<ChatPhotoPickResult>;
  /** resize가 있으면 그 크기로 줄이고, JPEG(압축 quality)로 저장해 기기 파일 uri를 돌려준다 */
  toJpeg(uri: string, resize: { width: number; height: number } | null, quality: number): Promise<string>;
};

/** 고른 사진 1장을 긴 변 1600px 이하 JPEG로 만든 기기 파일 uri. 취소하거나 사진이 없으면 null */
export function createChatPhotoPicker(deps: ChatPhotoPickerDeps): () => Promise<string | null> {
  return async () => {
    const result = await deps.launch();
    if (result.canceled) return null;
    const asset = result.assets?.[0];
    if (!asset) return null;
    return deps.toJpeg(asset.uri, fitLongEdge(asset.width, asset.height), CHAT_IMAGE.quality);
  };
}

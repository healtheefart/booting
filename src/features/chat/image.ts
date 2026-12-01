// 채팅 사진 1장(CHAT-R5). 크기 계산, 경로 규칙, 고르기 판단만 둔다. 기기 기능은 photo/native-picker.ts가 넘긴다.
// 버킷 값은 supabase/migrations/20261123000416_chat_images.sql과 같다.

export const CHAT_IMAGE = {
  bucket: 'chat-images',
  /** 긴 변 최대 px */
  maxLongEdge: 1600,
  /** JPEG 압축 품질 */
  quality: 0.8,
  /** 줄인 파일이 maxBytes를 넘으면 차례로 낮춰 다시 저장할 품질(#195) */
  fallbackQualities: [0.6, 0.4],
  /** 버킷 크기 상한(2MB, 마이그레이션 file_size_limit과 같은 값) */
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

/** manipulator에 넘길 줄이기 크기. 긴 변 하나만 정한다(다른 변은 manipulator가 비율대로). */
export type LongEdgeResize = { width: number } | { height: number };

/**
 * 긴 변 하나만 담은 줄이기 크기. 이미 작거나 크기를 모르면 null.
 * 가로·세로를 둘 다 넘기면 EXIF 회전이 다르게 반영되는 기기에서 사진이 찌그러질 수 있다.
 */
export function longEdgeResize(w: number, h: number, max: number = CHAT_IMAGE.maxLongEdge): LongEdgeResize | null {
  const fit = fitLongEdge(w, h, max);
  if (!fit) return null;
  return w >= h ? { width: fit.width } : { height: fit.height };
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
  /** resize가 있으면 그 긴 변으로 비율을 지켜 줄이고, JPEG(압축 quality)로 저장해 기기 파일 uri를 돌려준다 */
  toJpeg(uri: string, resize: LongEdgeResize | null, quality: number): Promise<string>;
  /** 기기 파일 크기(바이트) */
  sizeOf(uri: string): Promise<number>;
};

/** 보낼 사진. tooLarge면 가장 낮은 품질로도 maxBytes를 넘어 올리지 않는다(#195) */
export type PreparedChatPhoto = { uri: string; tooLarge: boolean };

/**
 * 고른 사진 1장을 긴 변 1600px 이하 JPEG로 만든다. 취소하거나 사진이 없으면 null.
 * 파일이 2MB(버킷 상한)를 넘으면 품질 0.6 → 0.4로 낮춰 다시 저장하고, 그래도 넘으면 tooLarge(#195).
 */
export function createChatPhotoPicker(deps: ChatPhotoPickerDeps): () => Promise<PreparedChatPhoto | null> {
  return async () => {
    const result = await deps.launch();
    if (result.canceled) return null;
    const asset = result.assets?.[0];
    if (!asset) return null;
    const resize = longEdgeResize(asset.width, asset.height);
    let uri = '';
    for (const quality of [CHAT_IMAGE.quality, ...CHAT_IMAGE.fallbackQualities]) {
      uri = await deps.toJpeg(asset.uri, resize, quality);
      if ((await deps.sizeOf(uri)) <= CHAT_IMAGE.maxBytes) return { uri, tooLarge: false };
    }
    return { uri, tooLarge: true };
  };
}

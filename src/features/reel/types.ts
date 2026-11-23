// 하루 영상 RPC `day_reel` 행(06-reel 설계, Task 8 Interfaces).
export type ReelClip = {
  record_id: string;
  video_path: string | null;
  thumb_path: string | null;
  duration_ms: number;
  captured_at: string;
  values: Record<string, unknown>;
  video_expired: boolean;
};

export type NoticeMessage = '보관 기간이 지난 영상' | '불러오지 못한 클립';

export type Step =
  | { kind: 'play'; index: number; preloadIndex: number | null }
  | { kind: 'notice'; index: number; message: NoticeMessage; ms: 1500 }
  | { kind: 'done' };

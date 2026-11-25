// 출력은 720x1280 mp4로 고정이다(ADR-0003, REEL-R5).
export type MergeOptions = {
  width: 720;
  height: 1280;
  /** 결과 파일을 둘 폴더. `file://`로 시작해도 되고 경로만 줘도 된다 */
  outputDir: string;
  /** 결과 파일 이름(확장자 포함). 예: `merged.mp4` */
  outputName: string;
};

export type MergeResult = {
  /** 합친 mp4의 `file://` URI */
  uri: string;
};

/** 합치기 진행률(0~1). 합치는 동안 약 0.1초마다 온다 */
export type ProgressEvent = { progress: number };

export type ClipMergerEvents = {
  onProgress: (event: ProgressEvent) => void;
};

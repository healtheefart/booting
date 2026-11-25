// clip-merger: 하루 영상을 기기 안에서 mp4 하나로 합치는 Expo 네이티브 모듈(ADR-0003, REEL-R5)
import ClipMergerModule from './src/ClipMergerModule';
import type { MergeOptions, MergeResult } from './src/ClipMerger.types';

export type { MergeOptions, MergeResult } from './src/ClipMerger.types';

export function merge(uris: string[], opts: MergeOptions): Promise<MergeResult> {
  return ClipMergerModule.merge(uris, opts);
}

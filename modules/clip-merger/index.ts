// clip-merger: 하루 영상을 기기 안에서 mp4 하나로 합치는 Expo 네이티브 모듈(ADR-0003, REEL-R5)
import type { EventSubscription } from 'expo';

import ClipMergerModule from './src/ClipMergerModule';
import type { MergeOptions, MergeResult, ProgressEvent } from './src/ClipMerger.types';

export type { MergeOptions, MergeResult, ProgressEvent } from './src/ClipMerger.types';

export function merge(uris: string[], opts: MergeOptions): Promise<MergeResult> {
  if (!ClipMergerModule) {
    return Promise.reject(
      Object.assign(new Error('clip-merger 네이티브 모듈이 이 빌드에 없어요'), { code: 'E_MERGE_FAILED' }),
    );
  }
  return ClipMergerModule.merge(uris, opts);
}

/** 진행 중인 합치기를 멈춘다. 기다리던 merge는 `E_CANCELED`로 거부된다 */
export function cancel(): void {
  ClipMergerModule?.cancel();
}

/** 합치기 진행률(0~1) 구독. 다 쓰면 `remove()`한다 */
export function addProgressListener(listener: (event: ProgressEvent) => void): EventSubscription {
  return ClipMergerModule ? ClipMergerModule.addListener('onProgress', listener) : { remove() {} };
}

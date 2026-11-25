import { NativeModule, requireNativeModule } from 'expo';

import type { ClipMergerEvents, MergeOptions, MergeResult } from './ClipMerger.types';

declare class ClipMergerModule extends NativeModule<ClipMergerEvents> {
  /**
   * 클립을 순서대로 이어 붙여 mp4 하나로 만든다. 한 번에 하나만 돈다.
   * 거부 코드: `E_MERGE_FAILED`(실패·이미 합치는 중), `E_NO_SPACE`(저장 공간 부족), `E_CANCELED`(cancel로 멈춤)
   */
  merge(uris: string[], opts: MergeOptions): Promise<MergeResult>;
  /** 진행 중인 합치기를 멈추고 만들던 파일을 지운다. 합치는 중이 아니면 아무것도 하지 않는다 */
  cancel(): void;
}

// 네이티브 모듈은 이 파일을 import하는 순간 찾는다. 테스트에서는 이 모듈을 mock한다.
export default requireNativeModule<ClipMergerModule>('ClipMerger');

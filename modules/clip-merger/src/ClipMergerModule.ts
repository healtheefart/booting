import { NativeModule, requireNativeModule } from 'expo';

import type { MergeOptions, MergeResult } from './ClipMerger.types';

declare class ClipMergerModule extends NativeModule {
  /** 클립을 순서대로 이어 붙여 mp4 하나로 만든다. 실패하면 코드 `E_MERGE_FAILED`로 거부한다 */
  merge(uris: string[], opts: MergeOptions): Promise<MergeResult>;
}

// 네이티브 모듈은 이 파일을 import하는 순간 찾는다. 테스트에서는 이 모듈을 mock한다.
export default requireNativeModule<ClipMergerModule>('ClipMerger');

import type { MergeRunner } from './runner';
import type { BarButtonId } from './bar-view';

/**
 * 합치기 바 버튼을 실행기 호출로 바꾼다. saveDenied는 준비된 영상을 저장하려다 사진 저장 권한이 거절됐다는 뜻이다(REEL-R6).
 * `retry`는 이미 합치는 중이면(busy) 새로 시작하지 않고 그대로 둔다.
 */
export async function runBarAction(
  id: BarButtonId,
  runner: Pick<MergeRunner, 'cancel' | 'choose' | 'dismiss' | 'retry'>,
  openSettings: () => Promise<unknown> | void,
): Promise<{ saveDenied: boolean }> {
  switch (id) {
    case 'cancel':
      await runner.cancel();
      break;
    case 'save':
    case 'share':
      return { saveDenied: (await runner.choose(id)) === 'permission_denied' };
    case 'settings':
      await openSettings();
      break;
    case 'retry':
      await runner.retry();
      break;
    case 'close':
      await runner.dismiss();
      break;
  }
  return { saveDenied: false };
}

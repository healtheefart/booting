import { barStrings } from './bar-strings';
import { barView, DONE_NOTICE_MS } from './bar-view';
import { mergeErrorMessage } from './messages';
import type { MergeJob } from './types';

const job = (over: Partial<MergeJob> = {}): MergeJob => ({
  id: 'j1',
  request: { kind: 'day', dayKey: '2026-11-25', intent: 'ask' },
  status: 'downloading',
  progress: 0,
  skipped: 0,
  fileName: 'booting_2026-11-25.mp4',
  tempDir: 'file:///cache/merge/j1/',
  outputUri: null,
  error: null,
  ...over,
});

const ids = (v: ReturnType<typeof barView>) => v?.buttons.map((b) => b.id);

describe('barView', () => {
  it('MY-R6: 작업이 없으면 바를 보이지 않는다', () => {
    expect(barView(null)).toBeNull();
  });

  it('MY-R6: 취소한 작업도 바를 보이지 않는다', () => {
    expect(barView(job({ status: 'canceled' }))).toBeNull();
  });

  it('MY-R6: 내려받는 중은 진행률 %와 [취소]를 보여 준다', () => {
    const v = barView(job({ status: 'downloading', progress: 0.2 }));
    expect(v).toMatchObject({ tone: 'progress', text: barStrings.downloading, percent: 20, percentLabel: '20%' });
    expect(ids(v)).toEqual(['cancel']);
    expect(v?.a11y).toBe('영상을 받고 있어요 20%');
  });

  it('MY-R6: 합치는 중은 진행률을 반올림해 보여 주고 [취소]가 있다', () => {
    const v = barView(job({ status: 'merging', progress: 0.676 }));
    expect(v).toMatchObject({ text: barStrings.merging, percent: 68 });
    expect(ids(v)).toEqual(['cancel']);
  });

  it('MY-R5: 준비되면 [저장] [공유] [닫기]를 보여 준다', () => {
    const v = barView(job({ status: 'ready', progress: 0.95 }));
    expect(v).toMatchObject({ tone: 'ready', text: barStrings.ready, percent: null, autoDismissMs: null });
    expect(ids(v)).toEqual(['save', 'share', 'close']);
  });

  it('MY-R5: 저장·공유하는 중에는 버튼이 없다(취소할 수 없다)', () => {
    const v = barView(job({ status: 'saving', progress: 0.95 }));
    expect(v).toMatchObject({ text: barStrings.saving, percent: 95 });
    expect(v?.buttons).toEqual([]);
  });

  it('MY-R6: 끝나면 완료 안내를 잠시 보여 주고 스스로 닫는다', () => {
    const v = barView(job({ status: 'done', progress: 1 }));
    expect(v).toMatchObject({ tone: 'done', text: barStrings.done, notice: null, autoDismissMs: DONE_NOTICE_MS });
    expect(ids(v)).toEqual(['close']);
  });

  it('MY-R5: 빠진 클립이 있으면 개수를 안내한다(준비됐을 때와 끝났을 때)', () => {
    expect(barView(job({ status: 'ready', skipped: 2 }))?.notice).toBe('보관 기간이 지난 영상 2개는 빼고 합쳤어요');
    const done = barView(job({ status: 'done', skipped: 1 }));
    expect(done?.notice).toBe('보관 기간이 지난 영상 1개는 빼고 합쳤어요');
    expect(done?.autoDismissMs).toBeGreaterThan(DONE_NOTICE_MS); // 읽을 시간을 더 준다
  });

  it('REEL-R8: 실패하면 오류 문구와 [다시 시도] [닫기]를 보여 주고 스스로 닫지 않는다', () => {
    const v = barView(job({ status: 'failed', error: 'download_failed' }));
    expect(v).toMatchObject({ tone: 'error', text: mergeErrorMessage('download_failed'), autoDismissMs: null });
    expect(ids(v)).toEqual(['retry', 'close']);
  });

  it('REEL-R6: 사진 저장 권한이 없으면 [설정 열기] [다시 시도] [닫기]를 보여 준다', () => {
    const v = barView(job({ status: 'failed', error: 'permission_denied' }));
    expect(v?.text).toBe(mergeErrorMessage('permission_denied'));
    expect(ids(v)).toEqual(['settings', 'retry', 'close']);
  });

  it('REEL-R6: 준비된 영상을 저장하려다 권한이 거절되면 영상은 두고 설정 열기와 저장·공유를 다시 고르게 한다', () => {
    const v = barView(job({ status: 'ready' }), true);
    expect(v).toMatchObject({ tone: 'error', text: mergeErrorMessage('permission_denied'), notice: null });
    expect(ids(v)).toEqual(['settings', 'save', 'share', 'close']);
  });

  it('MY-R5: 합칠 영상이 없으면 다시 시도해도 같으니 [닫기]만 보여 준다', () => {
    const v = barView(job({ status: 'failed', error: 'no_clips' }));
    expect(v?.text).toBe(mergeErrorMessage('no_clips'));
    expect(ids(v)).toEqual(['close']);
  });

  it('REEL-R8: 오류 코드가 없는 실패도 일반 문구로 보여 준다', () => {
    expect(barView(job({ status: 'failed', error: null }))?.text).toBe(mergeErrorMessage('unknown'));
  });

  it('MY-R6: 모든 버튼에 이름(접근성 레이블)이 있다', () => {
    const all = [
      barView(job({ status: 'merging' })),
      barView(job({ status: 'ready' })),
      barView(job({ status: 'failed', error: 'merge_failed' })),
      barView(job({ status: 'failed', error: 'permission_denied' })),
    ];
    for (const v of all) for (const b of v?.buttons ?? []) expect(b.a11y.length).toBeGreaterThan(0);
  });
});

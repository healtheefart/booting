import { barStrings as s } from './bar-strings';
import { mergeErrorMessage, skippedNotice } from './messages';
import type { MergeJob } from './types';

// 전역 합치기 바에 보일 것(MY-R5, MY-R6, REEL-R6, R8, R11). 화면(MergeProgressBar)은 이 값을 그리기만 한다.

export type BarButtonId = 'cancel' | 'save' | 'share' | 'retry' | 'settings' | 'close';
export type BarButton = { id: BarButtonId; label: string; a11y: string };

export type BarView = {
  tone: 'progress' | 'ready' | 'done' | 'error';
  text: string;
  /** 진행률(0~100). 진행 중이 아니면 null */
  percent: number | null;
  percentLabel: string | null;
  /** 빠진 클립 수 안내 */
  notice: string | null;
  buttons: BarButton[];
  /** 이 시간(ms) 뒤에 스스로 닫는다. null이면 닫기 전까지 둔다 */
  autoDismissMs: number | null;
  a11y: string;
};

/** 끝났다는 안내를 보여 주는 시간(토스트 대신, 새 의존성 없이 바 자리에서) */
export const DONE_NOTICE_MS = 4000;
const DONE_NOTICE_WITH_SKIP_MS = 7000;

const button = (id: BarButtonId): BarButton => {
  switch (id) {
    case 'cancel':
      return { id, label: s.cancel, a11y: s.cancelLabel };
    case 'save':
      return { id, label: s.save, a11y: s.saveLabel };
    case 'share':
      return { id, label: s.share, a11y: s.shareLabel };
    case 'retry':
      return { id, label: s.retry, a11y: s.retryLabel };
    case 'settings':
      return { id, label: s.openSettings, a11y: s.openSettingsLabel };
    case 'close':
      return { id, label: s.close, a11y: s.closeLabel };
  }
};

const progressView = (text: string, progress: number, buttons: BarButton[]): BarView => {
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return {
    tone: 'progress',
    text,
    percent,
    percentLabel: s.percentLabel(percent),
    notice: null,
    buttons,
    autoDismissMs: null,
    a11y: s.progressLabel(text, percent),
  };
};

/**
 * 작업이 없거나 취소했으면 null(바를 보이지 않는다). 취소하면 임시 폴더는 실행기가 지운다(MY-R6).
 * `saveDenied`: 준비된 영상을 저장하려다 사진 저장 권한이 없어서 거절당했다(REEL-R6). 영상은 그대로 두고 설정 열기를 안내한다.
 */
export function barView(job: MergeJob | null, saveDenied = false): BarView | null {
  if (job === null || job.status === 'canceled') return null;
  const notice = job.skipped > 0 ? skippedNotice(job.skipped) : null;
  const plain = (
    tone: BarView['tone'],
    text: string,
    buttons: BarButton[],
    autoDismissMs: number | null,
    note: string | null = notice,
  ): BarView => ({
    tone,
    text,
    percent: null,
    percentLabel: null,
    notice: note,
    buttons,
    autoDismissMs,
    a11y: note ? `${text}. ${note}` : text,
  });

  switch (job.status) {
    case 'downloading':
      return progressView(s.downloading, job.progress, [button('cancel')]);
    case 'merging':
      return progressView(s.merging, job.progress, [button('cancel')]);
    case 'saving':
      return { ...progressView(s.saving, job.progress, []), notice };
    case 'ready':
      if (saveDenied) {
        const buttons = [button('settings'), button('save'), button('share'), button('close')];
        return plain('error', mergeErrorMessage('permission_denied'), buttons, null, null);
      }
      return plain('ready', s.ready, [button('save'), button('share'), button('close')], null);
    case 'done':
      return plain('done', s.done, [button('close')], notice ? DONE_NOTICE_WITH_SKIP_MS : DONE_NOTICE_MS);
    case 'failed': {
      const code = job.error ?? 'unknown';
      const buttons =
        code === 'permission_denied'
          ? [button('settings'), button('retry'), button('close')]
          : code === 'no_clips'
            ? [button('close')]
            : [button('retry'), button('close')];
      return plain('error', mergeErrorMessage(code), buttons, null, null);
    }
  }
}

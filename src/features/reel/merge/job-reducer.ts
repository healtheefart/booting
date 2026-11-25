import { mergeFileName } from './file-name';
import { mergeTempDir } from './temp';
import type { MergeEvent, MergeJob, MergeRequest } from './types';

const TERMINAL = ['done', 'failed', 'canceled'];

export function createJob(id: string, req: MergeRequest, cacheDir: string): MergeJob {
  return {
    id,
    request: req,
    status: 'downloading',
    progress: 0,
    skipped: 0,
    fileName: mergeFileName(req),
    tempDir: mergeTempDir(cacheDir, id),
    outputUri: null,
    error: null,
  };
}

export const isActive = (job: MergeJob | null): boolean => job !== null && !TERMINAL.includes(job.status);

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

// 진행률: 내려받기 0~0.4, 합치기 0.4~0.95, 합친 직후 0.95, 끝 1. 줄어들지 않는다.
export function mergeJobReducer(job: MergeJob, ev: MergeEvent): MergeJob {
  if (TERMINAL.includes(job.status)) return job;
  const up = (p: number) => Math.max(job.progress, p);
  switch (ev.type) {
    case 'download-progress': {
      const ratio = ev.total > 0 ? clamp01(ev.done / ev.total) : 0;
      return { ...job, progress: up(0.4 * ratio) };
    }
    case 'merge-progress':
      return { ...job, status: 'merging', progress: up(0.4 + 0.55 * clamp01(ev.ratio)) };
    case 'merged':
      return { ...job, status: 'ready', progress: up(0.95), outputUri: ev.uri };
    case 'saving':
      return { ...job, status: 'saving', progress: up(0.95) };
    case 'finished':
      return { ...job, status: 'done', progress: 1 };
    case 'failed':
      return { ...job, status: 'failed', error: ev.error };
    case 'canceled':
      return { ...job, status: 'canceled' };
  }
}

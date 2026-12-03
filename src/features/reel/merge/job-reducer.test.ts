import { mergeErrorMessage } from './messages';
import { createJob, isActive, mergeJobReducer } from './job-reducer';
import type { MergeErrorCode, MergeEvent, MergeJob } from './types';

const fresh = () => createJob('j1', { kind: 'day', dayKey: '2026-11-23', intent: 'save' }, 'file:///cache/');
const run = (job: MergeJob, ...evs: MergeEvent[]) => evs.reduce(mergeJobReducer, job);

it('REEL-R12: 작업 생성 초기값', () => {
  expect(fresh()).toMatchObject({
    id: 'j1',
    status: 'downloading',
    progress: 0,
    skipped: 0,
    fileName: 'booting_2026-11-23.mp4',
    tempDir: 'file:///cache/merge/j1/',
    outputUri: null,
    error: null,
  });
});

it('REEL-R12: 내려받기 진행률 2/4 → 0.2, 합치기 0.5 → 0.675, merged → 0.95와 ready, finished → 1과 done', () => {
  const d = run(fresh(), { type: 'download-progress', done: 2, total: 4 });
  expect(d.progress).toBeCloseTo(0.2);
  const m = run(d, { type: 'merge-progress', ratio: 0.5 });
  expect(m.status).toBe('merging');
  expect(m.progress).toBeCloseTo(0.675);
  const r = run(m, { type: 'merged', uri: 'file:///out.mp4' });
  expect(r).toMatchObject({ status: 'ready', progress: 0.95, outputUri: 'file:///out.mp4' });
  expect(run(r, { type: 'saving' })).toMatchObject({ status: 'saving', progress: 0.95 });
  expect(run(r, { type: 'finished' })).toMatchObject({ status: 'done', progress: 1 });
});

it('REEL-R12: 내려받기 total 0이면 비율 0', () => {
  expect(run(fresh(), { type: 'download-progress', done: 0, total: 0 }).progress).toBe(0);
});

it('REEL-R12: 진행률은 줄지 않음', () => {
  const j = run(fresh(), { type: 'merge-progress', ratio: 0 }, { type: 'download-progress', done: 1, total: 4 });
  expect(j.progress).toBeCloseTo(0.4);
  const k = run(
    fresh(),
    { type: 'download-progress', done: 3, total: 4 },
    { type: 'download-progress', done: 1, total: 4 },
  );
  expect(k.progress).toBeCloseTo(0.3);
});

it('REEL-R12: canceled 뒤 progress·merged 이벤트는 무시', () => {
  const c = run(fresh(), { type: 'canceled' });
  expect(c.status).toBe('canceled');
  const after = run(
    c,
    { type: 'download-progress', done: 1, total: 2 },
    { type: 'merge-progress', ratio: 1 },
    { type: 'merged', uri: 'x' },
    { type: 'finished' },
  );
  expect(after).toEqual(c);
});

it('REEL-R8: failed 뒤 merged 무시, error 유지', () => {
  const f = run(fresh(), { type: 'failed', error: 'no_space' });
  expect(f).toMatchObject({ status: 'failed', error: 'no_space' });
  const after = run(f, { type: 'merged', uri: 'x' }, { type: 'failed', error: 'unknown' }, { type: 'canceled' });
  expect(after).toEqual(f);
  expect(after.outputUri).toBeNull();
});

it('REEL-R12: isActive는 ready까지 true, done·failed·canceled는 false', () => {
  const base = fresh();
  expect(isActive(null)).toBe(false);
  expect(isActive(base)).toBe(true);
  expect(isActive({ ...base, status: 'merging' })).toBe(true);
  expect(isActive({ ...base, status: 'ready' })).toBe(true);
  expect(isActive({ ...base, status: 'saving' })).toBe(true);
  expect(isActive({ ...base, status: 'done' })).toBe(false);
  expect(isActive({ ...base, status: 'failed' })).toBe(false);
  expect(isActive({ ...base, status: 'canceled' })).toBe(false);
});

it('REEL-R8: 오류 코드마다 문구', () => {
  const expected: Record<MergeErrorCode, string> = {
    no_clips: '합칠 수 있는 영상이 없어요',
    download_failed: '영상을 내려받지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.',
    merge_failed: '영상을 합치지 못했어요. 잠시 뒤에 다시 해 주세요.',
    no_space: '저장 공간이 부족해요. 공간을 비우고 잠시 뒤에 다시 해 주세요.',
    permission_denied: '사진 저장 권한이 꺼져 있어요. 설정에서 켜 주세요',
    unknown: '잠시 뒤에 다시 해 주세요.',
  };
  for (const [code, msg] of Object.entries(expected)) {
    expect(mergeErrorMessage(code as MergeErrorCode)).toBe(msg);
  }
});

it('REEL-R12: ready 뒤 늦은 merge-progress는 상태를 바꾸지 않음', () => {
  const r = run(fresh(), { type: 'merged', uri: 'file:///out.mp4' });
  expect(run(r, { type: 'merge-progress', ratio: 0.5 })).toEqual(r);
  expect(run(r, { type: 'download-progress', done: 1, total: 2 })).toEqual(r);
  const s = run(r, { type: 'saving' });
  expect(run(s, { type: 'merge-progress', ratio: 1 })).toEqual(s);
  expect(run(s, { type: 'download-progress', done: 2, total: 2 })).toEqual(s);
});

import { canShareReel, reelMergeRequest, startReelMerge } from './share-actions';
import type { ReelClip } from './types';

const clip = (expired: boolean): ReelClip => ({
  record_id: 'r',
  video_path: expired ? null : 'g/c/r.mp4',
  thumb_path: null,
  duration_ms: 3000,
  captured_at: '2026-11-25T01:00:00Z',
  values: {},
  video_expired: expired,
  memo: null,
});

describe('canShareReel', () => {
  it('REEL-R5: 모든 클립이 만료면 저장·공유 비활성', () => {
    expect(canShareReel([clip(true), clip(true)])).toBe(false);
    expect(canShareReel([])).toBe(false);
  });
  it('REEL-R5: 하나라도 남아 있으면 활성', () => {
    expect(canShareReel([clip(true), clip(false)])).toBe(true);
  });
});

describe('reelMergeRequest', () => {
  const base = { challengeId: 'c1', userId: 'u1', dayKey: '2026-11-25' };
  it('REEL-R6: 하루 영상 저장 요청은 내 제목을 파일 제목으로', () => {
    expect(reelMergeRequest({ ...base, title: { title: '기본', custom_title: '내 제목' }, intent: 'save' })).toEqual({
      kind: 'reel',
      ...base,
      title: '내 제목',
      intent: 'save',
    });
  });
  it('REEL-R6: 내 제목이 없으면 기본 제목, 둘 다 모르면 대체 제목', () => {
    expect(reelMergeRequest({ ...base, title: { title: '기본', custom_title: null }, intent: 'save' }).title).toBe(
      '기본',
    );
    expect(reelMergeRequest({ ...base, title: null, intent: 'save' }).title).toBe('하루 영상');
  });
  it('REEL-R7: 공유는 intent share로 시작', () => {
    expect(reelMergeRequest({ ...base, title: null, intent: 'share' }).intent).toBe('share');
  });
});

describe('startReelMerge', () => {
  const args = { challengeId: 'c1', userId: 'u1', dayKey: '2026-11-25', title: null };
  it('REEL-R5: 시작하면 안내 없음, 요청을 runner에 넘긴다', async () => {
    const start = jest.fn(async () => ({ ok: true as const }));
    expect(await startReelMerge({ start }, { ...args, intent: 'share' })).toEqual({ message: null });
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ kind: 'reel', intent: 'share' }));
  });
  it('REEL-R5: 이미 합치는 중이면 "이미 합치는 중이에요" 안내', async () => {
    const start = jest.fn(async () => ({ ok: false as const, reason: 'busy' as const, job: {} as never }));
    expect(await startReelMerge({ start }, { ...args, intent: 'save' })).toEqual({ message: '이미 합치는 중이에요' });
  });
});

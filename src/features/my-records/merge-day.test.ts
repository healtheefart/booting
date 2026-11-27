import { startDayMerge } from './merge-day';
import { strings } from './strings';
import type { MyDayClipRow } from './types';

const clip = (over: Partial<MyDayClipRow> = {}): MyDayClipRow => ({
  record_id: 'r1',
  challenge_id: 'c1',
  group_id: 'g1',
  group_name: '가족',
  title: '걷기',
  custom_title: null,
  icon: null,
  captured_at: '2026-11-25T01:00:00Z',
  values: {},
  fields: [],
  video_path: 'u/r1.mp4',
  thumb_path: null,
  duration_ms: 3000,
  video_expired: false,
  ...over,
});

describe('startDayMerge', () => {
  it('MY-R5: 합칠 수 있으면 그날 전체를 intent ask로 시작한다', async () => {
    const start = jest.fn(async () => ({ ok: true as const }));
    await expect(startDayMerge({ start }, '2026-11-25', [clip()])).resolves.toEqual({ message: null });
    expect(start).toHaveBeenCalledWith({ kind: 'day', dayKey: '2026-11-25', intent: 'ask' });
  });

  it('MY-R5: 보관 기간이 다 지났으면 시작하지 않고 안내한다', async () => {
    const start = jest.fn();
    const res = await startDayMerge({ start }, '2026-11-25', [clip({ video_expired: true, video_path: null })]);
    expect(res).toEqual({ message: strings.mergeNone });
    expect(start).not.toHaveBeenCalled();
  });

  it('MY-R6: 이미 합치는 중이면 새로 시작하지 않고 안내한다', async () => {
    const start = jest.fn(async () => ({ ok: false as const, reason: 'busy' as const, job: {} as never }));
    await expect(startDayMerge({ start }, '2026-11-25', [clip()])).resolves.toEqual({
      message: strings.alreadyMerging,
    });
  });
});

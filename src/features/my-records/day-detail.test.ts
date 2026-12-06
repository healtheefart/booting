import { canMergeDay, groupDayClips } from './day-detail';
import type { MyDayClipRow } from './types';

function clip(over: Partial<MyDayClipRow>): MyDayClipRow {
  return {
    record_id: 'r1',
    challenge_id: 'c1',
    group_id: 'g1',
    group_name: '우리 가족',
    title: '걷기',
    custom_title: null,
    icon: null,
    captured_at: '2026-11-20T01:00:00.000Z',
    values: {},
    fields: [],
    video_path: 'g1/c1/u1/r1.mp4',
    thumb_path: null,
    duration_ms: 3000,
    video_expired: false,
    ...over,
  };
}

describe('groupDayClips', () => {
  it('GRP-R24: 1대1 방(group_name null)은 넘긴 방 이름 표로 채운다', () => {
    const rows = [clip({ group_id: 'd1', group_name: null })];
    expect(groupDayClips(rows, { d1: '엄마' })[0]?.groupName).toBe('엄마');
    expect(groupDayClips(rows)[0]?.groupName).toBe('');
  });

  it('MY-R4: 챌린지별 묶음, custom_title 우선', () => {
    const rows = [
      clip({
        record_id: 'b2',
        challenge_id: 'cb',
        title: '절약',
        group_name: '친구들',
        captured_at: '2026-11-20T05:00:00.000Z',
      }),
      clip({
        record_id: 'a1',
        challenge_id: 'ca',
        title: '걷기',
        custom_title: '내 산책',
        icon: '🚶',
        captured_at: '2026-11-20T03:00:00.000Z',
      }),
      clip({
        record_id: 'b1',
        challenge_id: 'cb',
        title: '절약',
        group_name: '친구들',
        captured_at: '2026-11-20T01:00:00.000Z',
      }),
    ];
    const groups = groupDayClips(rows);
    expect(groups.map((g) => g.challengeId)).toEqual(['cb', 'ca']);
    expect(groups[0]).toMatchObject({ title: '절약', icon: null, groupName: '친구들', showReel: true });
    expect(groups[0]?.records.map((r) => r.record_id)).toEqual(['b1', 'b2']);
    expect(groups[1]).toMatchObject({ title: '내 산책', icon: '🚶', groupName: '우리 가족', showReel: true });
    expect(groups[1]?.records.map((r) => r.record_id)).toEqual(['a1']);
    expect(groupDayClips([])).toEqual([]);
  });
});

describe('canMergeDay', () => {
  it('MY-R5: 전부 만료면 canMergeDay false', () => {
    expect(canMergeDay([clip({ video_expired: true }), clip({ record_id: 'r2', video_expired: true })])).toBe(false);
    expect(canMergeDay([clip({ video_expired: true }), clip({ record_id: 'r2' })])).toBe(true);
    expect(canMergeDay([])).toBe(false);
  });

  it('MY-R5: video_path null 행도 묶음에 들어감', () => {
    const rows = [
      clip({ record_id: 'x1', video_path: null, video_expired: true }),
      clip({ record_id: 'x2', captured_at: '2026-11-20T02:00:00.000Z' }),
    ];
    const groups = groupDayClips(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.records.map((r) => r.record_id)).toEqual(['x1', 'x2']);
    expect(groups[0]?.records[0]?.video_path).toBeNull();
    expect(canMergeDay(rows)).toBe(true);
    expect(canMergeDay([rows[0]!])).toBe(false);
  });
});

import type { UploadJob } from '@/src/lib/upload-queue';

import { mergePendingIntoList, mergePendingIntoMonth, pendingJobs } from './pending';
import type { ChallengeInfo, MyMonthRow, MyRecordRow } from './types';

function job(over: Partial<UploadJob>): UploadJob {
  return {
    id: 'j1',
    userId: 'u1',
    challengeId: 'c1',
    groupId: 'g1',
    videoUri: 'file:///v.mp4',
    thumbUri: null,
    values: {},
    capturedAt: '2026-11-20T01:00:00.000Z',
    durationMs: 3000,
    attempts: 0,
    state: 'pending',
    ...over,
  };
}

function row(over: Partial<MyRecordRow>): MyRecordRow {
  return {
    record_id: 'r1',
    challenge_id: 'c1',
    group_id: 'g1',
    group_name: '우리 가족',
    title: '걷기',
    custom_title: null,
    icon: null,
    captured_at: '2026-11-19T01:00:00.000Z',
    day_key: '2026-11-19',
    values: {},
    fields: [],
    thumb_path: null,
    ...over,
  };
}

const info: ChallengeInfo = {
  c1: { title: '걷기', custom_title: '내 산책', icon: '🚶', group_name: '우리 가족' },
  c2: { title: '절약', custom_title: null, icon: null, group_name: '친구들' },
};

describe('pendingJobs', () => {
  it('MY-R7: rejected는 올리는 중에 넣지 않음', () => {
    const jobs = [
      job({ id: 'a', state: 'pending' }),
      job({ id: 'b', state: 'uploading' }),
      job({ id: 'c', state: 'stalled' }),
      job({ id: 'd', state: 'rejected', rejectCode: 'challenge_ended' }),
    ];
    expect(pendingJobs(jobs, 'u1').map((j) => j.id)).toEqual(['a', 'b', 'c']);
    const listed = mergePendingIntoList([], jobs, info, 'u1').map((i) => (i.kind === 'pending' ? i.job.id : ''));
    expect(listed).not.toContain('d');
    expect(listed).toHaveLength(3);
    const month = mergePendingIntoMonth([], [jobs[3] as UploadJob], info, '2026-11', 'u1');
    expect(month).toEqual({});
  });
});

describe('mergePendingIntoList', () => {
  it('MY-R7: 목록 맨 위에 pending, 서버에 같은 id가 있으면 제외', () => {
    const rows = [row({ record_id: 'dup' }), row({ record_id: 'r2', captured_at: '2026-11-18T01:00:00.000Z' })];
    const jobs = [
      job({ id: 'old', capturedAt: '2026-11-20T01:00:00.000Z', challengeId: 'c2' }),
      job({ id: 'new', capturedAt: '2026-11-21T01:00:00.000Z' }),
      job({ id: 'dup', capturedAt: '2026-11-22T01:00:00.000Z' }),
    ];
    const list = mergePendingIntoList(rows, jobs, info, 'u1');
    expect(list).toEqual([
      { kind: 'pending', job: jobs[1], title: '내 산책', groupName: '우리 가족' },
      { kind: 'pending', job: jobs[0], title: '절약', groupName: '친구들' },
      { kind: 'server', row: rows[0] },
      { kind: 'server', row: rows[1] },
    ]);
  });

  it('챌린지 정보가 없는 job은 목록에 넣지 않음', () => {
    const list = mergePendingIntoList([], [job({ id: 'x', challengeId: 'unknown' })], info, 'u1');
    expect(list).toEqual([]);
  });
});

describe('mergePendingIntoMonth', () => {
  it('MY-R7: 캘린더 03:59 KST 대기열 기록은 전날 칸에 pending 표시', () => {
    // 2026-11-21 03:59 KST = 2026-11-20T18:59Z → day_key 2026-11-20
    const jobs = [job({ id: 'a', capturedAt: '2026-11-20T18:59:00.000Z' })];
    const month = mergePendingIntoMonth([], jobs, info, '2026-11', 'u1');
    expect(month).toEqual({ '2026-11-20': { items: [{ challengeId: 'c1', icon: '🚶', pending: true, count: 1 }] } });
  });

  it('MY-R7: 같은 날 같은 챌린지가 서버에도 있으면 칸 하나에 pending true', () => {
    const rows: MyMonthRow[] = [
      { day_key: '2026-11-20', challenge_id: 'c1', icon: '🚶', record_count: 2 },
      { day_key: '2026-11-20', challenge_id: 'c2', icon: null, record_count: 1 },
    ];
    const jobs = [
      job({ id: 'a', capturedAt: '2026-11-20T01:00:00.000Z' }),
      job({ id: 'b', capturedAt: '2026-11-20T02:00:00.000Z' }),
    ];
    const month = mergePendingIntoMonth(rows, jobs, info, '2026-11', 'u1');
    expect(month['2026-11-20']?.items).toEqual([
      { challengeId: 'c1', icon: '🚶', pending: true, count: 2 },
      { challengeId: 'c2', icon: null, pending: false, count: 1 },
    ]);
  });

  it('#249: 칸 항목의 count는 그날 그 챌린지 기록 수이고, 서버에 없는 챌린지는 올리는 중 작업 수로 센다', () => {
    const rows: MyMonthRow[] = [{ day_key: '2026-11-20', challenge_id: 'c1', icon: '🚶', record_count: 3 }];
    const jobs = [
      job({ id: 'a', challengeId: 'c2', capturedAt: '2026-11-20T01:00:00.000Z' }),
      job({ id: 'b', challengeId: 'c2', capturedAt: '2026-11-20T02:00:00.000Z' }),
    ];
    const month = mergePendingIntoMonth(rows, jobs, info, '2026-11', 'u1');
    expect(month['2026-11-20']?.items.map((it) => [it.challengeId, it.count])).toEqual([
      ['c1', 3],
      ['c2', 2],
    ]);
  });

  it('MY-R7: 다른 달 job은 넣지 않음', () => {
    const jobs = [
      job({ id: 'a', capturedAt: '2026-10-31T01:00:00.000Z' }),
      // 2026-12-01 03:00 KST는 11/30 칸이다.
      job({ id: 'b', capturedAt: '2026-11-30T18:00:00.000Z' }),
      job({ id: 'c', capturedAt: '2026-12-01T01:00:00.000Z' }),
    ];
    const month = mergePendingIntoMonth([], jobs, info, '2026-11', 'u1');
    expect(Object.keys(month)).toEqual(['2026-11-30']);
  });

  it('서버 행이 없고 챌린지 정보도 없는 job은 넣지 않음', () => {
    const jobs = [job({ id: 'a', challengeId: 'unknown' })];
    expect(mergePendingIntoMonth([], jobs, info, '2026-11', 'u1')).toEqual({});
  });
});

describe('현재 사용자 작업만', () => {
  it('MY-R7: 다른 사용자의 대기열 작업은 올리는 중에 넣지 않음', () => {
    const jobs = [
      job({ id: 'mine', capturedAt: '2026-11-20T01:00:00.000Z' }),
      job({ id: 'theirs', userId: 'u2', capturedAt: '2026-11-21T01:00:00.000Z', challengeId: 'c2' }),
    ];
    expect(pendingJobs(jobs, 'u1').map((j) => j.id)).toEqual(['mine']);

    const list = mergePendingIntoList([], jobs, info, 'u1');
    expect(list.map((i) => (i.kind === 'pending' ? i.job.id : ''))).toEqual(['mine']);

    const month = mergePendingIntoMonth([], jobs, info, '2026-11', 'u1');
    expect(month).toEqual({ '2026-11-20': { items: [{ challengeId: 'c1', icon: '🚶', pending: true, count: 1 }] } });
  });

  it('MY-R7: 다른 사용자의 작업은 같은 날 서버 칸의 pending도 켜지 않음', () => {
    const rows: MyMonthRow[] = [{ day_key: '2026-11-20', challenge_id: 'c1', icon: '🚶', record_count: 1 }];
    const jobs = [job({ id: 'theirs', userId: 'u2', capturedAt: '2026-11-20T01:00:00.000Z' })];
    const month = mergePendingIntoMonth(rows, jobs, info, '2026-11', 'u1');
    expect(month['2026-11-20']?.items).toEqual([{ challengeId: 'c1', icon: '🚶', pending: false, count: 1 }]);
  });
});

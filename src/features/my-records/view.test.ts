import type { UploadJob } from '@/src/lib/upload-queue';

import type { ListItem } from './pending';
import type { MyDayClipRow, MyRecordRow } from './types';
import {
  challengeInfoOf,
  dayCellView,
  dayRecordView,
  dayTitle,
  listDayStrips,
  listRowView,
  monthTitle,
  weekRows,
} from './view';

const row = (over: Partial<MyRecordRow> = {}): MyRecordRow => ({
  record_id: 'r1',
  challenge_id: 'c1',
  group_id: 'g1',
  group_name: '우리 가족',
  title: '걷기',
  custom_title: null,
  icon: '🚶',
  captured_at: '2026-11-24T23:12:00Z', // KST 08:12
  day_key: '2026-11-25',
  values: { amount: 4500, memo: '커피' },
  fields: [
    { key: 'amount', label: '금액', kind: 'number', unit: '원', sort_order: 1 },
    { key: 'memo', label: '메모', kind: 'text', unit: null, sort_order: 2 },
  ],
  thumb_path: 'u/r1.jpg',
  ...over,
});

const job = (over: Partial<UploadJob> = {}): UploadJob => ({
  id: 'j1',
  userId: 'u1',
  challengeId: 'c1',
  groupId: 'g1',
  videoUri: 'file:///v.mp4',
  thumbUri: null,
  values: {},
  capturedAt: '2026-11-24T23:12:00Z',
  durationMs: 3000,
  attempts: 0,
  state: 'uploading',
  ...over,
});

describe('my-records view', () => {
  it('GRP-R24: 1대1 방 기록(group_name null)은 넘긴 방 이름 표로 이름·레이블을 채운다', () => {
    const v = listRowView({ kind: 'server', row: row({ group_id: 'd1', group_name: null }) }, {}, { d1: '엄마' });
    expect(v.groupName).toBe('엄마');
    expect(v.a11y).toContain('엄마');
    const cards = [
      { challenge_id: 'c1', group_id: 'd1', title: '걷기', custom_title: null, icon: null, group_name: null },
    ];
    expect(challengeInfoOf(cards as Parameters<typeof challengeInfoOf>[0], { d1: '엄마' }).c1?.group_name).toBe('엄마');
  });

  it('MY-R3: 달 제목과 날짜 제목', () => {
    expect(monthTitle('2026-11')).toBe('2026년 11월');
    expect(dayTitle('2026-11-05')).toBe('11월 5일');
  });

  it('MY-R2: 서버 행은 내 제목 우선 제목, 그룹 이름, 날짜, 시각·입력값 요약, 썸네일 주소를 보여 준다', () => {
    const item: ListItem = { kind: 'server', row: row({ custom_title: '아침 산책' }) };
    const v = listRowView(item, { 'u/r1.jpg': 'https://s/r1' });
    expect(v).toMatchObject({
      key: 'r1',
      title: '아침 산책',
      groupName: '우리 가족',
      dateLabel: '11월 25일',
      line: '08:12 · ₩4,500 · 커피',
      thumbUrl: 'https://s/r1',
      uploading: false,
    });
    expect(v.a11y).toContain('아침 산책');
    expect(v.a11y).toContain('우리 가족');
    expect(v.a11y).toContain('08:12');
  });

  it('MY-R2: 서명 URL이 없으면 썸네일 주소는 null', () => {
    expect(listRowView({ kind: 'server', row: row() }, {}).thumbUrl).toBeNull();
    expect(listRowView({ kind: 'server', row: row({ thumb_path: null }) }, {}).thumbUrl).toBeNull();
  });

  it('MY-R7: 올리는 중인 행은 "올리는 중" 표시와 촬영 시각만 보여 준다', () => {
    const item: ListItem = { kind: 'pending', job: job(), title: '걷기', groupName: '우리 가족' };
    const v = listRowView(item, {});
    expect(v).toMatchObject({
      key: 'pending-j1',
      title: '걷기',
      dateLabel: '11월 25일',
      line: '08:12',
      thumbUrl: null,
      uploading: true,
    });
    expect(v.a11y).toContain('올리는 중');
  });

  it('REC-R12: 서버에 올라간 내 기록만 삭제 대상(기록 id·챌린지 id), 올리는 중인 행은 없음', () => {
    expect(listRowView({ kind: 'server', row: row() }, {}).deleteTarget).toEqual({
      recordId: 'r1',
      challengeId: 'c1',
    });
    const pending: ListItem = { kind: 'pending', job: job(), title: '걷기', groupName: '우리 가족' };
    expect(listRowView(pending, {}).deleteTarget).toBeNull();
  });

  it('MY-R3: 기록이 있는 칸은 표시 최대 3개와 +N, 아이콘 없으면 점', () => {
    const items = [
      { challengeId: 'a', icon: '🏃', pending: false, count: 1 },
      { challengeId: 'b', icon: null, pending: false, count: 1 },
      { challengeId: 'c', icon: '💊', pending: false, count: 1 },
      { challengeId: 'd', icon: '📚', pending: false, count: 1 },
      { challengeId: 'e', icon: '💧', pending: false, count: 1 },
    ];
    const v = dayCellView('2026-11-25', { items }, '2026-11-25', null);
    expect(v.marks).toEqual([{ kind: 'icon', icon: '🏃' }, { kind: 'dot' }, { kind: 'icon', icon: '💊' }]);
    expect(v.moreLabel).toBe('+2');
    expect(v.dayNumber).toBe('25');
    expect(v.hasRecords).toBe(true);
    expect(v.isToday).toBe(true);
    expect(v.a11y).toBe('11월 25일, 기록 5개');
  });

  it('#249: 칸 레이블은 챌린지 수가 아니라 그날 기록 수로 센다', () => {
    const items = [
      { challengeId: 'a', icon: '🏃', pending: false, count: 2 },
      { challengeId: 'b', icon: null, pending: false, count: 3 },
    ];
    expect(dayCellView('2026-11-25', { items }, '2026-11-01', null).a11y).toBe('11월 25일, 기록 5개');
    const one = { items: [{ challengeId: 'a', icon: '🏃', pending: false, count: 2 }] };
    expect(dayCellView('2026-11-25', one, '2026-11-01', null).a11y).toBe('11월 25일, 기록 2개');
  });

  it('MY-R3: 기록이 없는 칸은 표시도 +N도 없고 눌러도 열리지 않는다', () => {
    const v = dayCellView('2026-11-03', undefined, '2026-11-25', null);
    expect(v).toMatchObject({ marks: [], moreLabel: null, hasRecords: false, pending: false, isToday: false });
    expect(v.a11y).toBe('11월 3일, 기록 없음');
  });

  it('MY-R7: 올리는 중인 기록이 있는 칸은 표시하고 읽어 준다', () => {
    const cell = { items: [{ challengeId: 'a', icon: null, pending: true, count: 1 }] };
    const v = dayCellView('2026-11-25', cell, '2026-11-01', '2026-11-25');
    expect(v.pending).toBe(true);
    expect(v.selected).toBe(true);
    expect(v.a11y).toBe('11월 25일, 기록 1개, 올리는 중');
  });

  it('MY-R3: 달 그리드는 주마다 7칸이고 첫 주는 그 달 1일의 요일부터 시작한다', () => {
    const weeks = weekRows('2026-11'); // 2026-11-01은 일요일
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]?.[0]).toEqual({ dayKey: '2026-11-01' });
    expect(weeks.flat().filter((c) => c !== null)).toHaveLength(30);
  });

  it('MY-R4: 날짜 상세 기록 한 줄은 시각·입력값 요약, 만료면 안내 문구', () => {
    const clip: MyDayClipRow = {
      record_id: 'r1',
      challenge_id: 'c1',
      group_id: 'g1',
      group_name: '우리 가족',
      title: '걷기',
      custom_title: null,
      icon: null,
      captured_at: '2026-11-24T23:12:00Z',
      values: { amount: 4500 },
      fields: [{ key: 'amount', label: '금액', kind: 'number', unit: '원', sort_order: 1 }],
      video_path: null,
      thumb_path: 'u/r1.jpg',
      duration_ms: 3000,
      video_expired: true,
    };
    expect(dayRecordView(clip, { 'u/r1.jpg': 'https://s/r1' })).toEqual({
      key: 'r1',
      line: '08:12 · ₩4,500',
      thumbUrl: 'https://s/r1',
      note: '보관 기간이 지났어요',
    });
    expect(dayRecordView({ ...clip, video_expired: false, thumb_path: null }, {}).note).toBeNull();
  });

  it('MY-R2: 챌린지 정보는 내 챌린지 카드에서 만든다', () => {
    const cards = [{ challenge_id: 'c1', title: '걷기', custom_title: '아침', icon: '🚶', group_name: '가족' }];
    expect(challengeInfoOf(cards as Parameters<typeof challengeInfoOf>[0])).toEqual({
      c1: { title: '걷기', custom_title: '아침', icon: '🚶', group_name: '가족' },
    });
    expect(challengeInfoOf(undefined)).toEqual({});
  });
  it('디자인: 목록은 같은 날 기록의 첫 행 위에 그날 클립 썸네일 띠를 둠(받은 서명 URL만 씀)', () => {
    const items: ListItem[] = [
      {
        kind: 'pending',
        job: job({ id: 'j1', capturedAt: '2026-11-24T23:12:00Z' }),
        title: '걷기',
        groupName: '우리 가족',
      },
      { kind: 'server', row: row({ record_id: 'r1', thumb_path: 'u/r1.jpg' }) },
      { kind: 'server', row: row({ record_id: 'r2', thumb_path: 'u/r2.jpg' }) }, // URL을 못 받음
      { kind: 'server', row: row({ record_id: 'r3', day_key: '2026-11-24', thumb_path: null }) },
    ];
    const strips = listDayStrips(items, { 'u/r1.jpg': 'https://s/r1' });
    expect(strips).toHaveLength(4);
    expect(strips[0]).toEqual({
      key: 'strip-2026-11-25',
      title: '11월 25일',
      thumbs: [
        { key: 'pending-j1', url: null, uploading: true },
        { key: 'r1', url: 'https://s/r1', uploading: false },
        { key: 'r2', url: null, uploading: false },
      ],
      moreLabel: null,
    });
    expect(strips[1]).toBeNull();
    expect(strips[2]).toBeNull();
    expect(strips[3]).toMatchObject({ title: '11월 24일', thumbs: [{ key: 'r3', url: null, uploading: false }] });
  });

  it('디자인: 썸네일 띠는 최대 6개이고 나머지는 +N', () => {
    const items: ListItem[] = Array.from({ length: 8 }, (_, i) => ({
      kind: 'server' as const,
      row: row({ record_id: `r${i}` }),
    }));
    const [first] = listDayStrips(items, {});
    expect(first?.thumbs).toHaveLength(6);
    expect(first?.moreLabel).toBe('+2');
    expect(listDayStrips([], {})).toEqual([]);
  });
});

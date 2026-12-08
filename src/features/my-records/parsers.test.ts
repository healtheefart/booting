import { parseDayClipRows, parseMonthRows, parseRecordRows } from './parsers';

const field = { key: 'amount', label: '금액', kind: 'number', unit: '원', sort_order: 1 };
const record = {
  record_id: 'r1',
  challenge_id: 'c1',
  group_id: 'g1',
  group_name: '가족',
  title: '운동',
  custom_title: null,
  icon: '🏃',
  captured_at: '2026-11-25T01:00:00Z',
  day_key: '2026-11-25',
  values: { amount: 4500 },
  fields: [field],
  thumb_path: 'u/r1.jpg',
};

describe('my-records parsers', () => {
  it('GRP-R24: 1대1 방 기록은 group_name이 null이어도 읽는다', () => {
    expect(parseRecordRows([{ ...record, group_name: null }])[0]?.group_name).toBeNull();
    const clip = {
      ...record,
      video_path: null,
      duration_ms: 3000,
      video_expired: false,
    };
    const { day_key: _d, ...dayClip } = clip;
    expect(parseDayClipRows([{ ...dayClip, group_name: null }])[0]?.group_name).toBeNull();
  });

  it('MY-R2: my_records_page 행을 좁힌다', () => {
    expect(parseRecordRows([record])).toEqual([record]);
  });

  it('MY-R2: 결과가 null이면 빈 목록', () => {
    expect(parseRecordRows(null)).toEqual([]);
    expect(parseMonthRows(undefined)).toEqual([]);
    expect(parseDayClipRows(null)).toEqual([]);
  });

  it('MY-R2: 모양이 틀린 응답은 던진다', () => {
    expect(() => parseRecordRows([{ ...record, captured_at: 1 }])).toThrow();
    expect(() => parseRecordRows([{ ...record, fields: [{ ...field, kind: 'color' }] }])).toThrow();
  });

  it('MY-R3: my_records_by_month 행을 좁힌다', () => {
    const row = { day_key: '2026-11-25', challenge_id: 'c1', icon: null, record_count: 2 };
    expect(parseMonthRows([row])).toEqual([row]);
    expect(() => parseMonthRows([{ ...row, record_count: '2' }])).toThrow();
  });

  it('MY-R4: my_day_clips 행을 좁히고 만료 클립의 video_path는 null이다', () => {
    const row = {
      record_id: 'r1',
      challenge_id: 'c1',
      group_id: 'g1',
      group_name: '가족',
      title: '운동',
      custom_title: '내 운동',
      icon: null,
      captured_at: '2026-11-25T01:00:00Z',
      values: {},
      fields: [],
      video_path: null,
      thumb_path: null,
      duration_ms: 3000,
      video_expired: true,
    };
    expect(parseDayClipRows([row])).toEqual([row]);
  });
});

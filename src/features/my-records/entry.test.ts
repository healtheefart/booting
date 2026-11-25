import { initialView, onDayPress, parseExpiringPush } from './entry';

describe('initialView', () => {
  it('MY-R8: 처음 열면 이번 달 캘린더, 선택 없음', () => {
    // 2026-11-25 12:00 KST
    expect(initialView(new Date('2026-11-25T03:00:00.000Z'))).toEqual({
      view: 'calendar',
      month: '2026-11',
      selectedDay: null,
    });
    expect(initialView(new Date('2026-11-25T03:00:00.000Z'), null).selectedDay).toBeNull();
  });

  it('MY-R8: 12/1 03:00 KST에는 11월', () => {
    // 2026-12-01 03:00 KST = 2026-11-30T18:00Z → day_key 2026-11-30
    expect(initialView(new Date('2026-11-30T18:00:00.000Z')).month).toBe('2026-11');
  });

  it('MY-R8: 푸시 dayKey 2026-03-14면 month 2026-03, selectedDay 2026-03-14', () => {
    expect(initialView(new Date('2026-11-25T03:00:00.000Z'), '2026-03-14')).toEqual({
      view: 'calendar',
      month: '2026-03',
      selectedDay: '2026-03-14',
    });
  });
});

describe('parseExpiringPush', () => {
  it('MY-R8: 잘못된 푸시 data는 null', () => {
    expect(parseExpiringPush({ kind: 'media_expiring', dayKey: '2026-03-14' })).toBe('2026-03-14');
    expect(parseExpiringPush(null)).toBeNull();
    expect(parseExpiringPush(undefined)).toBeNull();
    expect(parseExpiringPush('2026-03-14')).toBeNull();
    expect(parseExpiringPush({ kind: 'nudge', dayKey: '2026-03-14' })).toBeNull();
    expect(parseExpiringPush({ kind: 'media_expiring', dayKey: '2026-3-14' })).toBeNull();
    expect(parseExpiringPush({ kind: 'media_expiring', dayKey: 20260314 })).toBeNull();
    expect(parseExpiringPush({ kind: 'media_expiring' })).toBeNull();
  });
});

describe('parseExpiringPush 날짜 검사', () => {
  it('MY-R8: 존재하지 않는 날짜의 푸시 data는 null', () => {
    expect(parseExpiringPush({ kind: 'media_expiring', dayKey: '2026-13-40' })).toBeNull();
    expect(parseExpiringPush({ kind: 'media_expiring', dayKey: '2026-02-30' })).toBeNull();
    expect(parseExpiringPush({ kind: 'media_expiring', dayKey: '2026-00-10' })).toBeNull();
    expect(parseExpiringPush({ kind: 'media_expiring', dayKey: '2028-02-29' })).toBe('2028-02-29');
  });
});

describe('onDayPress', () => {
  it('MY-R4: 기록 없는 날 onDayPress는 navigate false', () => {
    expect(onDayPress('2026-11-20', false)).toEqual({ navigate: false });
    expect(onDayPress('2026-11-20', true)).toEqual({ navigate: true, href: '/my-records/2026-11-20' });
  });
});

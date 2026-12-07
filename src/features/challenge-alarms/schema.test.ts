import {
  alarmSchema,
  draftOfSettings,
  emptyAlarmDraft,
  MAX_ALARMS,
  newAlarmDraft,
  toAlarmRpcArgs,
  toAlarmSettings,
  type AlarmSettings,
} from './schema';
import { alarmStrings as s } from './strings';

const CID = '22222222-2222-4222-8222-222222222222';
const alarm = (weekdays: number[], time: string) => ({ weekdays, time });

describe('alarmSchema', () => {
  it('CHL-R19: 알림 3개까지와 다시 알림 끔·간격·횟수를 받는다', () => {
    const ok: AlarmSettings = {
      alarms: [alarm([1, 2, 3], '07:00'), alarm([6, 7], '21:30'), alarm([1], '00:00')],
      repeat: { intervalMin: 10, count: 3 },
    };
    expect(alarmSchema.safeParse(ok).success).toBe(true);
    expect(alarmSchema.safeParse({ alarms: [], repeat: null }).success).toBe(true);
    for (const intervalMin of [10, 20, 30, 60]) {
      for (const count of [1, 2, 3]) {
        expect(alarmSchema.safeParse({ alarms: [], repeat: { intervalMin, count } }).success).toBe(true);
      }
    }
  });

  it('CHL-R19: 알림 4개는 거부한다', () => {
    const four = [1, 2, 3, 4].map((d) => alarm([d], '08:00'));
    expect(MAX_ALARMS).toBe(3);
    expect(alarmSchema.safeParse({ alarms: four, repeat: null }).success).toBe(false);
  });

  it('CHL-R19: 요일 0개는 거부한다(요일 범위·중복도)', () => {
    expect(alarmSchema.safeParse({ alarms: [alarm([], '08:00')], repeat: null }).success).toBe(false);
    expect(alarmSchema.safeParse({ alarms: [alarm([0], '08:00')], repeat: null }).success).toBe(false);
    expect(alarmSchema.safeParse({ alarms: [alarm([8], '08:00')], repeat: null }).success).toBe(false);
    expect(alarmSchema.safeParse({ alarms: [alarm([1, 1], '08:00')], repeat: null }).success).toBe(false);
  });

  it('CHL-R19: 시각은 HH:MM, 24:00 미만만 받는다', () => {
    for (const t of ['24:00', '7:00', '07:60', '07:00:00', 'ab:cd']) {
      expect(alarmSchema.safeParse({ alarms: [alarm([1], t)], repeat: null }).success).toBe(false);
    }
    expect(alarmSchema.safeParse({ alarms: [alarm([1], '23:59')], repeat: null }).success).toBe(true);
  });

  it('CHL-R19: 다시 알림 간격 15는 거부한다(횟수 0·4도)', () => {
    expect(alarmSchema.safeParse({ alarms: [], repeat: { intervalMin: 15, count: 1 } }).success).toBe(false);
    expect(alarmSchema.safeParse({ alarms: [], repeat: { intervalMin: 10, count: 0 } }).success).toBe(false);
    expect(alarmSchema.safeParse({ alarms: [], repeat: { intervalMin: 10, count: 4 } }).success).toBe(false);
  });

  it('CHL-R19: 같은 요일·시각이 겹치는 알림은 거부한다', () => {
    const overlap = { alarms: [alarm([1, 2], '08:00'), alarm([2, 3], '08:00')], repeat: null };
    expect(alarmSchema.safeParse(overlap).success).toBe(false);
    // 요일이 겹쳐도 시각이 다르면, 시각이 같아도 요일이 다르면 괜찮다
    const fine = { alarms: [alarm([1, 2], '08:00'), alarm([2, 3], '08:01'), alarm([4], '08:00')], repeat: null };
    expect(alarmSchema.safeParse(fine).success).toBe(true);
  });
});

describe('toAlarmSettings', () => {
  it('CHL-R19: 시·분 입력을 HH:MM으로 맞추고 요일을 정렬한다', () => {
    const r = toAlarmSettings({
      alarms: [{ weekdays: [3, 1], hour: '7', minute: '5' }],
      repeat: { intervalMin: 20, count: 2 },
    });
    expect(r).toEqual({
      ok: true,
      value: { alarms: [{ weekdays: [1, 3], time: '07:05' }], repeat: { intervalMin: 20, count: 2 } },
    });
  });

  it('CHL-R19: 알림이 없으면 다시 알림도 끈다', () => {
    expect(toAlarmSettings({ alarms: [], repeat: { intervalMin: 10, count: 1 } })).toEqual({
      ok: true,
      value: { alarms: [], repeat: null },
    });
  });

  it('CHL-R19: 잘못된 입력은 쉬운 문구로 알린다', () => {
    expect(toAlarmSettings({ alarms: [{ weekdays: [], hour: '7', minute: '0' }], repeat: null })).toEqual({
      ok: false,
      message: s.errors.weekdays,
    });
    expect(toAlarmSettings({ alarms: [{ weekdays: [1], hour: '24', minute: '0' }], repeat: null })).toEqual({
      ok: false,
      message: s.errors.time,
    });
    expect(toAlarmSettings({ alarms: [{ weekdays: [1], hour: '', minute: '0' }], repeat: null })).toEqual({
      ok: false,
      message: s.errors.time,
    });
    expect(
      toAlarmSettings({
        alarms: [
          { weekdays: [1], hour: '8', minute: '0' },
          { weekdays: [1, 2], hour: '08', minute: '00' },
        ],
        repeat: null,
      }),
    ).toEqual({ ok: false, message: s.errors.overlap });
  });

  it('CHL-R19: 저장된 설정을 편집 값으로 되돌린다(초 단위 시각도 읽는다)', () => {
    expect(
      draftOfSettings(
        [
          { weekdays: [5, 1], at_time: '21:30:00' },
          { weekdays: [7], at_time: '06:05:00' },
        ],
        { intervalMin: 30, count: 2 },
      ),
    ).toEqual({
      alarms: [
        { weekdays: [1, 5], hour: '21', minute: '30' },
        { weekdays: [7], hour: '06', minute: '05' },
      ],
      repeat: { intervalMin: 30, count: 2 },
    });
    expect(draftOfSettings([], { intervalMin: null, count: null })).toEqual(emptyAlarmDraft);
    expect(newAlarmDraft()).toEqual({ weekdays: [], hour: '', minute: '' });
  });

  it('CHL-R19: RPC 인자는 요일·시각 목록과 다시 알림 두 값(끄면 둘 다 null)', () => {
    expect(toAlarmRpcArgs(CID, { alarms: [alarm([1], '08:00')], repeat: { intervalMin: 60, count: 1 } })).toEqual({
      p_challenge_id: CID,
      p_alarms: [{ weekdays: [1], time: '08:00' }],
      p_repeat_interval_min: 60,
      p_repeat_count: 1,
    });
    expect(toAlarmRpcArgs(CID, { alarms: [], repeat: null })).toEqual({
      p_challenge_id: CID,
      p_alarms: [],
      p_repeat_interval_min: null,
      p_repeat_count: null,
    });
  });
});

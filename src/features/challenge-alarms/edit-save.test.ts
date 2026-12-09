import { RpcError } from '@/src/features/challenges';

import { planAlarmSave, saveChallengeAndAlarms } from './edit-save';
import type { AlarmDraft } from './schema';
import { alarmStrings as s } from './strings';

const initial: AlarmDraft = { alarms: [{ weekdays: [1, 3], hour: '07', minute: '30' }], repeat: null };
const changed: AlarmDraft = { alarms: [{ weekdays: [1, 3], hour: '08', minute: '00' }], repeat: null };

const makeDeps = () => ({
  saveChallenge: jest.fn().mockResolvedValue(undefined),
  saveAlarms: jest.fn().mockResolvedValue(undefined),
});

describe('planAlarmSave', () => {
  it('CHL-R23: 알림이 그대로면 저장하지 않는다', () => {
    expect(planAlarmSave(initial, { ...initial })).toEqual({ kind: 'unchanged' });
  });

  it('CHL-R23: 글자만 다른 시각(7과 07)은 바뀐 것으로 보지 않는다', () => {
    const same: AlarmDraft = { alarms: [{ weekdays: [3, 1], hour: '7', minute: '30' }], repeat: null };
    expect(planAlarmSave(initial, same)).toEqual({ kind: 'unchanged' });
  });

  it('CHL-R23: 알림을 고쳤으면 저장할 설정을 돌려준다', () => {
    expect(planAlarmSave(initial, changed)).toEqual({
      kind: 'save',
      settings: { alarms: [{ weekdays: [1, 3], time: '08:00' }], repeat: null },
    });
  });

  it('CHL-R23: 알림 내용이 틀리면 오류 문구를 돌려준다', () => {
    const bad: AlarmDraft = { alarms: [{ weekdays: [], hour: '8', minute: '0' }], repeat: null };
    expect(planAlarmSave(initial, bad)).toEqual({ kind: 'invalid', message: s.errors.weekdays });
  });

  it('CHL-R23: 알림 절이 없거나(null) 아직 못 불러왔으면 바뀐 것이 없다', () => {
    expect(planAlarmSave(null, changed)).toEqual({ kind: 'unchanged' });
    expect(planAlarmSave(initial, null)).toEqual({ kind: 'unchanged' });
    expect(planAlarmSave(null, null)).toEqual({ kind: 'unchanged' });
  });
});

describe('saveChallengeAndAlarms', () => {
  it('CHL-R23: 알림을 고치고 [저장]을 누르면 챌린지와 함께 알림도 저장한다(#294)', async () => {
    const deps = makeDeps();
    const plan = planAlarmSave(initial, changed);
    const r = await saveChallengeAndAlarms(plan, deps);
    expect(r).toEqual({ ok: true, alarmsSaved: true });
    expect(deps.saveChallenge).toHaveBeenCalledTimes(1);
    expect(deps.saveAlarms).toHaveBeenCalledWith({ alarms: [{ weekdays: [1, 3], time: '08:00' }], repeat: null });
  });

  it('CHL-R23: 알림이 그대로면 set_challenge_alarms를 부르지 않는다', async () => {
    const deps = makeDeps();
    const r = await saveChallengeAndAlarms({ kind: 'unchanged' }, deps);
    expect(r).toEqual({ ok: true, alarmsSaved: false });
    expect(deps.saveChallenge).toHaveBeenCalledTimes(1);
    expect(deps.saveAlarms).not.toHaveBeenCalled();
  });

  it('CHL-R23: 알림 검증이 실패하면 챌린지도 저장하지 않는다', async () => {
    const deps = makeDeps();
    const r = await saveChallengeAndAlarms({ kind: 'invalid', message: s.errors.time }, deps);
    expect(r).toEqual({ ok: false, alarmError: s.errors.time });
    expect(deps.saveChallenge).not.toHaveBeenCalled();
    expect(deps.saveAlarms).not.toHaveBeenCalled();
  });

  it('CHL-R23: 챌린지 저장이 실패하면 그대로 던지고 알림은 저장하지 않는다', async () => {
    const deps = makeDeps();
    deps.saveChallenge.mockRejectedValue(new RpcError('not_allowed'));
    const plan = planAlarmSave(initial, changed);
    await expect(saveChallengeAndAlarms(plan, deps)).rejects.toBeInstanceOf(RpcError);
    expect(deps.saveAlarms).not.toHaveBeenCalled();
  });

  it('CHL-R23: 알림만 저장에 실패하면 알림 오류 문구를 돌려준다', async () => {
    const deps = makeDeps();
    deps.saveAlarms.mockRejectedValue(new RpcError('alarm_overlap'));
    const plan = planAlarmSave(initial, changed);
    const r = await saveChallengeAndAlarms(plan, deps);
    expect(r).toEqual({ ok: false, alarmError: s.errors.overlap });
    expect(deps.saveChallenge).toHaveBeenCalledTimes(1);
  });
});

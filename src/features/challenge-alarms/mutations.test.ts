import { QueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';

import { RpcError } from '@/src/features/challenges';

import { alarmErrorMessage, dismissChallengeAlarm, setAlarmsOptions, setChallengeAlarms } from './mutations';
import { alarmKeys } from './queryKeys';
import { alarmStrings as s } from './strings';

const CID = '22222222-2222-4222-8222-222222222222';
const RUN = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c0d';

function client(error: { message: string } | null = null) {
  const rpc = jest.fn(async (_n: string, _a: unknown) => ({ data: null, error }));
  return { c: { rpc } as unknown as SupabaseClient, rpc };
}

describe('challenge alarm mutations', () => {
  it('CHL-R19: 알림 저장은 set_challenge_alarms에 요일·시각 목록과 다시 알림을 보낸다', async () => {
    const { c, rpc } = client();
    await setChallengeAlarms(c, CID, {
      alarms: [{ weekdays: [1, 5], time: '07:30' }],
      repeat: { intervalMin: 30, count: 2 },
    });
    expect(rpc).toHaveBeenCalledWith('set_challenge_alarms', {
      p_challenge_id: CID,
      p_alarms: [{ weekdays: [1, 5], time: '07:30' }],
      p_repeat_interval_min: 30,
      p_repeat_count: 2,
    });
  });

  it('CHL-R23: 모두 끄면 빈 목록과 null 두 개를 보낸다', async () => {
    const { c, rpc } = client();
    await setChallengeAlarms(c, CID, { alarms: [], repeat: null });
    expect(rpc).toHaveBeenCalledWith('set_challenge_alarms', {
      p_challenge_id: CID,
      p_alarms: [],
      p_repeat_interval_min: null,
      p_repeat_count: null,
    });
  });

  it('CHL-R19: 보내기 전에 앱에서도 검사한다(잘못된 값은 서버를 부르지 않는다)', async () => {
    const { c, rpc } = client();
    await expect(
      setChallengeAlarms(c, CID, { alarms: [{ weekdays: [], time: '07:30' }], repeat: null }),
    ).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('CHL-R23: 서버 오류 코드는 RpcError로 던지고 쉬운 문구로 바꾼다', async () => {
    const { c } = client({ message: 'not_allowed' });
    const err = await setChallengeAlarms(c, CID, { alarms: [], repeat: null }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RpcError);
    expect(alarmErrorMessage(err)).toBe('만든 사람이나 방장만 할 수 있어요');
    expect(alarmErrorMessage(new RpcError('alarm_overlap'))).toBe(s.errors.overlap);
    expect(alarmErrorMessage(new RpcError('alarm_limit_reached'))).toBe(s.errors.tooMany);
    expect(alarmErrorMessage(new RpcError('invalid_alarms'))).toBe(s.errors.invalid);
    expect(alarmErrorMessage(new RpcError('challenge_ended'))).toBe('끝난 챌린지예요');
    expect(alarmErrorMessage(new Error('network'))).toBe('잠시 뒤에 다시 해 주세요.');
  });

  it('CHL-R22: 무시는 dismiss_challenge_alarm에 회차 id만 보내고 실패하면 던진다', async () => {
    const ok = client();
    await dismissChallengeAlarm(ok.c, RUN);
    expect(ok.rpc).toHaveBeenCalledWith('dismiss_challenge_alarm', { p_run_id: RUN });
    const bad = client({ message: 'not_authenticated' });
    await expect(dismissChallengeAlarm(bad.c, RUN)).rejects.toBeInstanceOf(RpcError);
  });

  it('CHL-R23: 저장에 성공하면 그 챌린지 알림 쿼리를 다시 읽는다', async () => {
    const qc = new QueryClient();
    const invalidate = jest.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
    const save = jest.fn(async () => undefined);
    const o = setAlarmsOptions(qc, save);
    const vars = { challengeId: CID, settings: { alarms: [], repeat: null } };
    await o.mutationFn(vars);
    expect(save).toHaveBeenCalledWith(CID, vars.settings);
    await o.onSuccess(undefined, vars);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: alarmKeys.detail(CID) });
  });
});

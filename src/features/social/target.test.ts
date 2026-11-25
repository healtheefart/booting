import { targetFilter, targetKey, toRpcArgs, type SocialTarget } from './target';

const reel: SocialTarget = { type: 'day_reel', userId: 'u1', challengeId: 'c1', dayKey: '2026-11-24' };

describe('target', () => {
  it('SOC-R1: day_reel targetKey는 user·challenge·day를 모두 담음', () => {
    expect(targetKey(reel)).toBe('day_reel:u1:c1:2026-11-24');
    expect(targetKey({ type: 'record', recordId: 'r1' })).toBe('record:r1');
    expect(targetKey({ type: 'message', messageId: 'm1' })).toBe('message:m1');
  });

  it('SOC-R1: toRpcArgs·targetFilter가 대상 종류별 컬럼을 채움', () => {
    expect(toRpcArgs({ type: 'record', recordId: 'r1' })).toEqual({
      p_target_type: 'record',
      p_target_id: 'r1',
      p_reel_user_id: null,
      p_reel_challenge_id: null,
      p_reel_day_key: null,
    });
    expect(toRpcArgs({ type: 'message', messageId: 'm1' }).p_target_id).toBe('m1');
    expect(toRpcArgs(reel)).toEqual({
      p_target_type: 'day_reel',
      p_target_id: null,
      p_reel_user_id: 'u1',
      p_reel_challenge_id: 'c1',
      p_reel_day_key: '2026-11-24',
    });
    expect(targetFilter({ type: 'record', recordId: 'r1' })).toEqual({ target_type: 'record', record_id: 'r1' });
    expect(targetFilter({ type: 'message', messageId: 'm1' })).toEqual({ target_type: 'message', message_id: 'm1' });
    expect(targetFilter(reel)).toEqual({
      target_type: 'day_reel',
      reel_user_id: 'u1',
      reel_challenge_id: 'c1',
      reel_day_key: '2026-11-24',
    });
  });
});

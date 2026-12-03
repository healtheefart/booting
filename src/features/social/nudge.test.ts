import { nudgeButtonState, nudgeCooldownWakeAt, nudgeErrorMessage } from './nudge';
import { nudgeStrings } from './nudge-strings';

// 그룹·챌린지 index가 끌어오는 네이티브 저장소는 가짜로 바꾼다(문구 함수만 쓴다).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NOW = new Date('2026-11-26T03:00:00.000Z');
const ready = { recorded_today: false, cooldown_until: null };

describe('nudgeButtonState', () => {
  it('SOC-R10: 예산형은 버튼 없음', () => {
    expect(nudgeButtonState(ready, 'budget', NOW).visible).toBe(false);
    expect(nudgeButtonState(ready, 'budget', NOW).enabled).toBe(false);
    expect(nudgeButtonState(ready, 'proof', NOW)).toEqual({ visible: true, enabled: true, label: '찌르기' });
    expect(nudgeButtonState(ready, 'accumulate', NOW)).toEqual({ visible: true, enabled: true, label: '찌르기' });
  });

  it('SOC-R10: 오늘 기록함 비활성', () => {
    expect(nudgeButtonState({ recorded_today: true, cooldown_until: null }, 'proof', NOW)).toEqual({
      visible: true,
      enabled: false,
      label: '오늘 기록함',
    });
    // 쿨다운 중이어도 오늘 기록했으면 '오늘 기록함'
    expect(
      nudgeButtonState({ recorded_today: true, cooldown_until: '2026-11-26T03:30:00.000Z' }, 'proof', NOW).label,
    ).toBe('오늘 기록함');
  });

  it("SOC-R3: 남은 61초는 '2분 뒤에…'", () => {
    const until = new Date(NOW.getTime() + 61_000).toISOString();
    expect(nudgeButtonState({ recorded_today: false, cooldown_until: until }, 'proof', NOW)).toEqual({
      visible: true,
      enabled: false,
      label: '2분 뒤에 다시 찌를 수 있어요',
    });
    const oneSec = new Date(NOW.getTime() + 1_000).toISOString();
    expect(nudgeButtonState({ recorded_today: false, cooldown_until: oneSec }, 'proof', NOW).label).toBe(
      '1분 뒤에 다시 찌를 수 있어요',
    );
  });

  it('SOC-R3: cooldown_until이 지났으면 활성', () => {
    const past = new Date(NOW.getTime() - 1_000).toISOString();
    expect(nudgeButtonState({ recorded_today: false, cooldown_until: past }, 'proof', NOW)).toEqual({
      visible: true,
      enabled: true,
      label: '찌르기',
    });
    // 정각이면 허용(60분 정각 허용과 같게)
    expect(nudgeButtonState({ recorded_today: false, cooldown_until: NOW.toISOString() }, 'proof', NOW).enabled).toBe(
      true,
    );
  });
});

describe('nudgeCooldownWakeAt', () => {
  const label = (until: string, now: Date) =>
    nudgeButtonState({ recorded_today: false, cooldown_until: until }, 'proof', now).label;

  it('SOC-R3: 남은 시간 문구는 분이 바뀔 때 다시 계산', () => {
    // 남은 59분 30초 → '60분 뒤에…'. 30초 뒤(남은 59분 정각)에 '59분 뒤에…'로 바뀌므로 그때 깬다
    const until = new Date(NOW.getTime() + 59 * 60_000 + 30_000).toISOString();
    const wake = nudgeCooldownWakeAt(until, NOW);
    expect(wake).toEqual(new Date(NOW.getTime() + 30_000));
    expect(label(until, NOW)).toBe('60분 뒤에 다시 찌를 수 있어요');
    expect(label(until, new Date(wake!.getTime() - 1))).toBe('60분 뒤에 다시 찌를 수 있어요');
    expect(label(until, wake!)).toBe('59분 뒤에 다시 찌를 수 있어요');
    // 그다음 깰 시각은 1분 뒤
    expect(nudgeCooldownWakeAt(until, wake!)).toEqual(new Date(wake!.getTime() + 60_000));
  });

  it('SOC-R3: 남은 1분 이하이면 제한이 풀리는 시각에 깨고, 풀렸거나 제한이 없으면 깨지 않음', () => {
    const until = new Date(NOW.getTime() + 45_000).toISOString();
    expect(nudgeCooldownWakeAt(until, NOW)).toEqual(new Date(until));
    expect(nudgeCooldownWakeAt(NOW.toISOString(), NOW)).toBeNull();
    expect(nudgeCooldownWakeAt(new Date(NOW.getTime() - 1_000).toISOString(), NOW)).toBeNull();
    expect(nudgeCooldownWakeAt(null, NOW)).toBeNull();
  });
});

describe('nudgeErrorMessage', () => {
  it("SOC-R3: nudge_cooldown detail '3600' → '60분 뒤에…'", () => {
    expect(nudgeErrorMessage('nudge_cooldown', '3600')).toBe('60분 뒤에 다시 찌를 수 있어요');
    expect(nudgeErrorMessage('nudge_cooldown', '61')).toBe('2분 뒤에 다시 찌를 수 있어요');
    // detail이 없거나 숫자가 아니면 분을 말하지 않는다
    expect(nudgeErrorMessage('nudge_cooldown')).toBe(nudgeStrings.cooldownUnknown);
    expect(nudgeErrorMessage('nudge_cooldown', 'abc')).toBe(nudgeStrings.cooldownUnknown);
    expect(nudgeErrorMessage('nudge_cooldown', '0')).toBe(nudgeStrings.cooldownUnknown);
  });

  it('SOC-R10: 찌르기 오류 코드마다 쉬운 문구, 그 밖은 그룹 오류 문구', () => {
    expect(nudgeErrorMessage('already_recorded')).toBe('오늘 이미 기록했어요');
    expect(nudgeErrorMessage('nudge_self')).toBe('나에게는 찌를 수 없어요.');
    expect(nudgeErrorMessage('nudge_budget')).toBe('예산형 챌린지는 찌를 수 없어요.');
    expect(nudgeErrorMessage('challenge_not_active')).toBe('챌린지 기간이 아니에요.');
    // 챌린지 기능과 같은 문구
    expect(nudgeErrorMessage('not_participant')).toBe('이 챌린지에 참여하고 있지 않아요.');
    // M1 rpcErrorMessage
    expect(nudgeErrorMessage('not_member')).toBe('이 그룹의 멤버가 아니에요');
    expect(nudgeErrorMessage('something_else')).toBe('잠시 뒤에 다시 해 주세요.');
  });
});

it('SOC-R3: 찌르기 버튼 접근성 레이블은 {닉네임}님 찌르기', () => {
  expect(nudgeStrings.buttonLabel('엄마')).toBe('엄마님 찌르기');
});

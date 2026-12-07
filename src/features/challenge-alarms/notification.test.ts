import { PUSH_DEFAULT_ACTION } from '@/src/lib/push/route';

import {
  ALARM_DISMISS_ACTION,
  ALARM_RECORD_ACTION,
  CHALLENGE_ALARM_CATEGORY,
  challengeAlarmCategory,
  challengeAlarmResponse,
  handleChallengeAlarmResponse,
  parseChallengeAlarmData,
} from './notification';

const RUN = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c0d';
const C = '22222222-2222-4222-8222-222222222222';
const G = '11111111-1111-4111-8111-111111111111';
const data = { kind: 'challenge_alarm', runId: RUN, challengeId: C, groupId: G };

describe('challenge alarm category', () => {
  it('CHL-R22: 카테고리 challenge_alarm에 [기록하기](앱 열기)와 [무시](앱 열지 않음)를 단다', () => {
    expect(CHALLENGE_ALARM_CATEGORY).toBe('challenge_alarm');
    expect(challengeAlarmCategory).toEqual({
      id: 'challenge_alarm',
      actions: [
        { identifier: 'record', buttonTitle: '기록하기', options: { opensAppToForeground: true } },
        { identifier: 'dismiss', buttonTitle: '무시', options: { opensAppToForeground: false } },
      ],
    });
    expect(ALARM_RECORD_ACTION).toBe('record');
    expect(ALARM_DISMISS_ACTION).toBe('dismiss');
  });
});

describe('parseChallengeAlarmData', () => {
  it('CHL-R22: kind가 challenge_alarm이고 uuid가 모두 맞을 때만 읽는다', () => {
    expect(parseChallengeAlarmData(data)).toEqual({ kind: 'challenge_alarm', runId: RUN, challengeId: C, groupId: G });
    expect(parseChallengeAlarmData({ ...data, kind: 'chat' })).toBeNull();
    expect(parseChallengeAlarmData({ ...data, type: 'challenge_alarm', kind: undefined })).toBeNull();
    expect(parseChallengeAlarmData({ ...data, runId: 'x' })).toBeNull();
    expect(parseChallengeAlarmData(null)).toBeNull();
  });
});

describe('challengeAlarmResponse', () => {
  it('CHL-R22: [기록하기]는 기록할 수 있으면 촬영 화면, 아니면 챌린지 탭', () => {
    expect(challengeAlarmResponse({ actionIdentifier: 'record', data, canRecord: true })).toEqual({
      type: 'open',
      href: `/record/${C}`,
    });
    expect(challengeAlarmResponse({ actionIdentifier: 'record', data, canRecord: false })).toEqual({
      type: 'open',
      href: '/',
    });
  });

  it('CHL-R22: 본문 탭도 [기록하기]와 같다', () => {
    expect(challengeAlarmResponse({ actionIdentifier: PUSH_DEFAULT_ACTION, data, canRecord: true })).toEqual({
      type: 'open',
      href: `/record/${C}`,
    });
    expect(challengeAlarmResponse({ actionIdentifier: PUSH_DEFAULT_ACTION, data, canRecord: false })).toEqual({
      type: 'open',
      href: '/',
    });
  });

  it('CHL-R22: [무시]는 앱을 열지 않고 그 회차를 무시한다', () => {
    expect(challengeAlarmResponse({ actionIdentifier: 'dismiss', data, canRecord: true })).toEqual({
      type: 'dismiss',
      runId: RUN,
    });
  });

  it('CHL-R22: 챌린지 알림이 아니거나 모르는 버튼이면 null', () => {
    expect(
      challengeAlarmResponse({ actionIdentifier: 'record', data: { kind: 'chat', groupId: G }, canRecord: true }),
    ).toBeNull();
    expect(
      challengeAlarmResponse({
        actionIdentifier: 'com.apple.UNNotificationDismissActionIdentifier',
        data,
        canRecord: true,
      }),
    ).toBeNull();
  });
});

describe('handleChallengeAlarmResponse', () => {
  const deps = (canRecord: (id: string) => Promise<boolean>) => ({
    canRecord: jest.fn(canRecord),
    navigate: jest.fn(),
    dismiss: jest.fn(async (_runId: string) => undefined),
  });

  it('CHL-R22: [기록하기]는 지금 기록할 수 있으면 촬영 화면, 아니면 챌린지 탭', async () => {
    const yes = deps(async () => true);
    await expect(handleChallengeAlarmResponse({ actionIdentifier: 'record', data }, yes)).resolves.toBe(true);
    expect(yes.canRecord).toHaveBeenCalledWith(C);
    expect(yes.navigate).toHaveBeenCalledWith(`/record/${C}`);

    const no = deps(async () => false);
    await handleChallengeAlarmResponse({ actionIdentifier: 'record', data }, no);
    expect(no.navigate).toHaveBeenCalledWith('/');

    // 묻다가 실패하면 기록할 수 없는 것으로 본다
    const failed = deps(async () => {
      throw new Error('offline');
    });
    await handleChallengeAlarmResponse({ actionIdentifier: PUSH_DEFAULT_ACTION, data }, failed);
    expect(failed.navigate).toHaveBeenCalledWith('/');
    expect(failed.dismiss).not.toHaveBeenCalled();
  });

  it('CHL-R22: [무시]는 기록 가능 여부를 묻지 않고 이동하지 않으며 dismiss만 부른다', async () => {
    const d = deps(async () => true);
    await expect(handleChallengeAlarmResponse({ actionIdentifier: 'dismiss', data }, d)).resolves.toBe(true);
    expect(d.dismiss).toHaveBeenCalledWith(RUN);
    expect(d.canRecord).not.toHaveBeenCalled();
    expect(d.navigate).not.toHaveBeenCalled();
  });

  it('CHL-R22: 챌린지 알림이 아니면 아무것도 하지 않는다', async () => {
    const d = deps(async () => true);
    await expect(
      handleChallengeAlarmResponse({ actionIdentifier: PUSH_DEFAULT_ACTION, data: { kind: 'chat', groupId: G } }, d),
    ).resolves.toBe(false);
    expect(d.canRecord).not.toHaveBeenCalled();
    expect(d.navigate).not.toHaveBeenCalled();
    expect(d.dismiss).not.toHaveBeenCalled();
  });
});

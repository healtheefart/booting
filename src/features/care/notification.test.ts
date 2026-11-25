import {
  DEFAULT_ACTION_IDENTIFIER as DEFAULT,
  CARE_CATEGORY,
  careNotificationAction,
  parseCarePushData,
} from './notification';

const I1 = '3f1c2b0e-5d34-4c1a-9b7e-0a1b2c3d4e5f';
const R1 = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c0d';
const G1 = 'c2d4e6f8-1a3b-4c5d-8e7f-9a0b1c2d3e4f';

describe('careNotificationAction', () => {
  it('CARE-R4: ack 액션은 acknowledge, 기본 탭은 확인 모달 경로', () => {
    const data = { kind: 'care_reminder', instanceId: I1 };
    expect(careNotificationAction({ actionIdentifier: 'ack', data })).toEqual({ type: 'acknowledge', instanceId: I1 });
    expect(careNotificationAction({ actionIdentifier: DEFAULT, data })).toEqual({
      type: 'open',
      href: `/(modals)/care-ack/${I1}`,
    });
  });
  it('CARE-R8: care_request 탭은 수락 모달 경로', () => {
    expect(
      careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'care_request', reminderId: R1 } }),
    ).toEqual({
      type: 'open',
      href: `/(modals)/care-request/${R1}`,
    });
  });
  it('CARE-R8: care_status 탭은 상세 경로', () => {
    expect(
      careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'care_status', reminderId: R1, groupId: G1 } }),
    ).toEqual({ type: 'open', href: `/group/${G1}/care/${R1}` });
  });
  it('CARE-R4: ack여도 care_reminder가 아니면 null', () => {
    expect(
      careNotificationAction({ actionIdentifier: 'ack', data: { kind: 'care_request', reminderId: R1 } }),
    ).toBeNull();
  });
  it('CARE-R4: 모르는 data는 null', () => {
    expect(careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'chat' } })).toBeNull();
    expect(careNotificationAction({ actionIdentifier: DEFAULT, data: null })).toBeNull();
    expect(parseCarePushData({ kind: 'care_reminder' })).toBeNull();
    expect(parseCarePushData('x')).toBeNull();
  });
});

describe('care 알림 검증', () => {
  it('CARE-R4: uuid가 아닌 id는 null(href 오염 방지)', () => {
    expect(parseCarePushData({ kind: 'care_reminder', instanceId: '../x' })).toBeNull();
    expect(parseCarePushData({ kind: 'care_request', reminderId: 'r1' })).toBeNull();
    expect(parseCarePushData({ kind: 'care_status', reminderId: R1, groupId: 'g/1' })).toBeNull();
    expect(
      careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'care_reminder', instanceId: 'i1?x' } }),
    ).toBeNull();
  });
  it('CARE-R4: 기본 탭과 ack 밖의 액션은 null', () => {
    const data = { kind: 'care_reminder', instanceId: I1 };
    expect(careNotificationAction({ actionIdentifier: 'other', data })).toBeNull();
    expect(careNotificationAction({ actionIdentifier: '', data })).toBeNull();
  });
});

describe('CARE_CATEGORY', () => {
  it('CARE-R4: 확인 액션 하나', () => {
    expect(CARE_CATEGORY).toEqual({
      id: 'care_reminder',
      actions: [{ identifier: 'ack', buttonTitle: '확인', options: { opensAppToForeground: true } }],
    });
  });
});

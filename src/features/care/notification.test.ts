import {
  DEFAULT_ACTION_IDENTIFIER as DEFAULT,
  CARE_CATEGORY,
  careNotificationAction,
  configureCareNotifications,
  handleCareResponse,
  parseCarePushData,
} from './notification';

const R1 = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c0d';
const G1 = 'c2d4e6f8-1a3b-4c5d-8e7f-9a0b1c2d3e4f';

describe('careNotificationAction', () => {
  it("CARE-R4: 'ack' 액션은 acknowledge, 기본 탭은 확인 모달 경로", () => {
    const data = { kind: 'care_reminder', reminderId: R1 };
    expect(careNotificationAction({ actionIdentifier: 'ack', data })).toEqual({ type: 'acknowledge', reminderId: R1 });
    expect(careNotificationAction({ actionIdentifier: DEFAULT, data })).toEqual({
      type: 'open',
      href: `/(modals)/care-ack/${R1}`,
    });
  });

  it('CARE-R9: 그만 받기 통보 탭은 그룹 챙겨주기 탭 경로', () => {
    expect(careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'care_status', groupId: G1 } })).toEqual({
      type: 'open',
      href: `/group/${G1}?tab=care`,
    });
  });

  it('CARE-R4/R5: 확인·미확인 통보 탭은 챙겨주기 상세 경로', () => {
    expect(
      careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'care_status', reminderId: R1, groupId: G1 } }),
    ).toEqual({ type: 'open', href: `/group/${G1}/care/${R1}` });
  });

  it('CARE-R4: ack여도 care_reminder가 아니면 null', () => {
    expect(
      careNotificationAction({ actionIdentifier: 'ack', data: { kind: 'care_status', reminderId: R1, groupId: G1 } }),
    ).toBeNull();
  });

  it('CARE-R4: 모르는 data는 null', () => {
    expect(careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'chat' } })).toBeNull();
    expect(careNotificationAction({ actionIdentifier: DEFAULT, data: null })).toBeNull();
    expect(parseCarePushData({ kind: 'care_reminder' })).toBeNull();
    expect(parseCarePushData({ kind: 'care_request', reminderId: R1 })).toBeNull();
    expect(parseCarePushData('x')).toBeNull();
  });

  it('CARE-R4: uuid가 아닌 id는 null(href 오염 방지)', () => {
    expect(parseCarePushData({ kind: 'care_reminder', reminderId: '../x' })).toBeNull();
    expect(parseCarePushData({ kind: 'care_status', reminderId: R1, groupId: 'g/1' })).toBeNull();
    expect(parseCarePushData({ kind: 'care_status', reminderId: 'r?1', groupId: G1 })).toBeNull();
    expect(
      careNotificationAction({ actionIdentifier: DEFAULT, data: { kind: 'care_reminder', reminderId: 'i1?x' } }),
    ).toBeNull();
  });

  it('CARE-R4: 기본 탭과 ack 밖의 액션은 null', () => {
    const data = { kind: 'care_reminder', reminderId: R1 };
    expect(careNotificationAction({ actionIdentifier: 'other', data })).toBeNull();
    expect(careNotificationAction({ actionIdentifier: '', data })).toBeNull();
  });
});

describe('parseCarePushData', () => {
  it('CARE-R9: care_status의 reminderId는 없으면 null', () => {
    expect(parseCarePushData({ kind: 'care_status', groupId: G1 })).toEqual({
      kind: 'care_status',
      groupId: G1,
      reminderId: null,
    });
    expect(parseCarePushData({ kind: 'care_reminder', reminderId: R1 })).toEqual({
      kind: 'care_reminder',
      reminderId: R1,
    });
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

describe('handleCareResponse', () => {
  const deps = () => ({
    acknowledge: jest.fn(async (_id: string) => undefined),
    navigate: jest.fn((_href: string) => undefined),
  });

  it('CARE-R4: 확인 버튼은 확인한 뒤 완료를 보여 줄 확인 모달을 연다', async () => {
    const d = deps();
    await expect(
      handleCareResponse({ actionIdentifier: 'ack', data: { kind: 'care_reminder', reminderId: R1 } }, d),
    ).resolves.toBe(true);
    expect(d.acknowledge).toHaveBeenCalledWith(R1);
    expect(d.navigate).toHaveBeenCalledWith(`/(modals)/care-ack/${R1}`);
    expect(d.acknowledge.mock.invocationCallOrder[0]).toBeLessThan(d.navigate.mock.invocationCallOrder[0] as number);
  });

  it('CARE-R4: 확인 버튼 처리가 실패(오프라인)하면 확인 모달을 열어 다시 누르게 한다', async () => {
    const d = deps();
    d.acknowledge.mockRejectedValueOnce(new Error('network'));
    await expect(
      handleCareResponse({ actionIdentifier: 'ack', data: { kind: 'care_reminder', reminderId: R1 } }, d),
    ).resolves.toBe(true);
    expect(d.navigate).toHaveBeenCalledWith(`/(modals)/care-ack/${R1}`);
  });

  it('CARE-R4/R9: 본문 탭은 확인하지 않고 경로만 연다', async () => {
    const d = deps();
    await handleCareResponse({ actionIdentifier: DEFAULT, data: { kind: 'care_status', groupId: G1 } }, d);
    expect(d.acknowledge).not.toHaveBeenCalled();
    expect(d.navigate).toHaveBeenCalledWith(`/group/${G1}?tab=care`);
  });

  it('CARE-R4: 챙겨주기 data가 아니면 아무것도 하지 않고 false', async () => {
    const d = deps();
    await expect(
      handleCareResponse({ actionIdentifier: DEFAULT, data: { kind: 'chat', groupId: G1 } }, d),
    ).resolves.toBe(false);
    expect(d.acknowledge).not.toHaveBeenCalled();
    expect(d.navigate).not.toHaveBeenCalled();
  });
});

describe('configureCareNotifications', () => {
  it('CARE-R4: 확인 버튼 카테고리를 등록한다', async () => {
    const setNotificationCategoryAsync = jest.fn(async () => undefined);
    await configureCareNotifications({ setNotificationCategoryAsync });
    expect(setNotificationCategoryAsync).toHaveBeenCalledWith('care_reminder', [
      { identifier: 'ack', buttonTitle: '확인', options: { opensAppToForeground: true } },
    ]);
  });
});

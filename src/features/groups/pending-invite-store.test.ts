import AsyncStorage from '@react-native-async-storage/async-storage';

import { PENDING_INVITE_STORAGE_KEY, usePendingInviteStore } from './pending-invite-store';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  usePendingInviteStore.setState({ code: null });
  await AsyncStorage.clear();
});

describe('usePendingInviteStore', () => {
  it('GRP-R6: 대기 초대 take()는 한 번만 값을 준다', () => {
    usePendingInviteStore.getState().set('aB3dE5fG7hJ9');
    expect(usePendingInviteStore.getState().take()).toBe('aB3dE5fG7hJ9');
    expect(usePendingInviteStore.getState().take()).toBeNull();
    expect(usePendingInviteStore.getState().code).toBeNull();
  });

  it('GRP-R6: 코드가 없으면 take()는 null', () => {
    expect(usePendingInviteStore.getState().take()).toBeNull();
  });

  it('GRP-R6: 새 코드는 이전 코드를 덮어쓴다', () => {
    usePendingInviteStore.getState().set('aaaaaaaaaaaa');
    usePendingInviteStore.getState().set('bbbbbbbbbbbb');
    expect(usePendingInviteStore.getState().take()).toBe('bbbbbbbbbbbb');
  });

  it('GRP-R6: 코드를 기기 저장소에 남긴다(앱을 껐다 켜도 유지)', async () => {
    usePendingInviteStore.getState().set('aB3dE5fG7hJ9');
    await new Promise((r) => setTimeout(r, 0));
    const raw = await AsyncStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    expect(JSON.parse(raw ?? '{}').state.code).toBe('aB3dE5fG7hJ9');
  });

  it('GRP-R6: 저장소에 남은 코드를 다시 불러온다', async () => {
    await AsyncStorage.setItem(
      PENDING_INVITE_STORAGE_KEY,
      JSON.stringify({ state: { code: 'cCcCcCcCcCcC' }, version: 0 }),
    );
    await usePendingInviteStore.persist.rehydrate();
    expect(usePendingInviteStore.getState().take()).toBe('cCcCcCcCcCcC');
  });
});

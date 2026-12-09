import { roomSettingsSections } from './room-menus';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('roomSettingsSections', () => {
  it('GRP-R22: 1대1 방 설정에는 내 방 이름, 채팅 알림 끄기, 나가기만 보인다', () => {
    expect(roomSettingsSections('direct', true)).toEqual({
      members: false,
      roomName: true,
      chatMute: true,
      invite: false,
      manage: false,
      leave: true,
      deleteRoom: false,
    });
    expect(roomSettingsSections('direct', false)).toEqual(roomSettingsSections('direct', true));
  });

  it('그룹은 지금처럼: 방장만 관리·삭제', () => {
    expect(roomSettingsSections('group', true)).toEqual({
      members: true,
      roomName: false,
      chatMute: true,
      invite: true,
      manage: true,
      leave: true,
      deleteRoom: true,
    });
    expect(roomSettingsSections('group', false)).toMatchObject({ manage: false, deleteRoom: false, invite: true });
  });
});

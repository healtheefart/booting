import * as direct from './index';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

it('GRP-R21~R24: index.ts가 1대1 방 기능을 공개한다', () => {
  expect(Object.keys(direct).sort()).toEqual(
    [
      'MutedBadge',
      'OpenDirectButton',
      'RoomHeaderTitle',
      'RoomListItem',
      'directErrorMessage',
      'directKeys',
      'directPartner',
      'directStrings',
      'isDirectClosedError',
      'roomSettingsSections',
      'roomTitle',
      'roomTitles',
      'sendFirstMessage',
      'useDirectRoom',
      'useDirectRooms',
      'useFirstSend',
      'useMutedRoomIds',
      'useRoomTitles',
    ].sort(),
  );
});

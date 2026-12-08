import * as chat from './index';

// 채팅 화면이 social(→ groups)을 쓰므로 AsyncStorage 네이티브 모듈을 흉내 낸다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

it('CHAT: index.ts가 순수 로직과 화면 조각·훅을 공개한다', () => {
  expect(Object.keys(chat).sort()).toEqual(
    [
      'CHAT_LIMITS',
      'ChatRoom',
      'Composer',
      'NotificationsOffBanner',
      'chatBlockKeep',
      'chatKeys',
      'chatStrings',
      'createReadThrottle',
      'formatUnread',
      'isAlreadySaved',
      'mergeMessages',
      'messageBodySchema',
      'olderCursor',
      'openReplyToChallengeRecord',
      'openReplyToRecord',
      'removeMessage',
      'replyTargetFromParam',
      'resyncSince',
      'sendMessage',
      'setChatSenderBlocked',
      'setStatus',
      'systemMessageRoute',
      'useChatMuted',
      'useSetChatMuted',
      'useUnreadCounts',
      'viewingChatGroupId',
    ].sort(),
  );
});

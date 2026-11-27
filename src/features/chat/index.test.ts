import * as chat from './index';

it('CHAT: index.ts가 순수 로직과 화면 조각·훅을 공개한다', () => {
  expect(Object.keys(chat).sort()).toEqual(
    [
      'CHAT_LIMITS',
      'ChatRoom',
      'NotificationsOffBanner',
      'chatKeys',
      'chatStrings',
      'createReadThrottle',
      'formatUnread',
      'isAlreadySaved',
      'mergeMessages',
      'messageBodySchema',
      'olderCursor',
      'removeMessage',
      'resyncSince',
      'setStatus',
      'systemMessageRoute',
      'useChatMuted',
      'useSetChatMuted',
      'useUnreadCounts',
      'viewingChatGroupId',
    ].sort(),
  );
});

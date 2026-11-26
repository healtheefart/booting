import * as chat from './index';

it('CHAT: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(chat).sort()).toEqual(
    [
      'CHAT_LIMITS',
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
    ].sort(),
  );
});

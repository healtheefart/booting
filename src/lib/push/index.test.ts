import * as push from './index';

it('CHAT-R8: index.ts가 푸시 순수 로직을 공개한다', () => {
  expect(Object.keys(push).sort()).toEqual(
    [
      'NUDGE_CATEGORY',
      'NUDGE_CHECK_ACTION',
      'NUDGE_RECORD_ACTION',
      'PUSH_DEFAULT_ACTION',
      'nudgeResponseRoute',
      'parsePushData',
      'pushDataSchema',
      'registrationAction',
      'routeForPush',
      'shouldPresent',
    ].sort(),
  );
});

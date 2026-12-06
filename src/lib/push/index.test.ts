import * as push from './index';

it('CHAT-R8: index.ts가 푸시 로직과 기기 연결 훅을 공개한다', () => {
  expect(Object.keys(push).sort()).toEqual(
    [
      'PUSH_DEFAULT_ACTION',
      'clearDevicePushToken',
      'configureNotifications',
      'deleteDevicePushToken',
      'parsePushData',
      'pushDataSchema',
      'readDevicePushToken',
      'rememberDevicePushToken',
      'registrationAction',
      'routeForPush',
      'shouldPresent',
      'useForgetPushTokens',
      'useNotificationPermission',
      'usePushRegistration',
      'usePushResponse',
    ].sort(),
  );
});

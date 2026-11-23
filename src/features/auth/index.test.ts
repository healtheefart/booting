import * as auth from './index';

it('AUTH: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(auth).sort()).toEqual(
    [
      'createCodeExchanger',
      'isOnboarded',
      'nicknameSchema',
      'resolveRoute',
      'shouldClearSession',
      'socialDefaults',
    ].sort(),
  );
});

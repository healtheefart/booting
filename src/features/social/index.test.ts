import * as social from './index';

// 그룹·챌린지 index가 끌어오는 네이티브 저장소는 가짜로 바꾼다(문구 함수만 쓴다).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

it('SOC: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(social).sort()).toEqual(
    [
      'REACTIONS',
      'applyToggle',
      'commentSchema',
      'nudgeButtonState',
      'nudgeErrorMessage',
      'remainingChars',
      'socialErrorMessage',
      'socialKeys',
      'summarizeReactions',
      'targetFilter',
      'targetKey',
      'toRpcArgs',
    ].sort(),
  );
});

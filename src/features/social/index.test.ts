import * as social from './index';

it('SOC: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(social).sort()).toEqual(
    [
      'REACTIONS',
      'applyToggle',
      'commentSchema',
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

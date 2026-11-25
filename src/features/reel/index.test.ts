import * as reel from './index';

it('REEL: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(reel).sort()).toEqual(
    ['createPlayerQueue', 'formatOverlay', 'hasReelEntry', 'isDayKey', 'ReelPlayer', 'reelStrings', 'useReel'].sort(),
  );
});

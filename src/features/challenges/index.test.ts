import * as challenges from './index';

it('CHL: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(challenges).sort()).toEqual(
    [
      'buildZodSchema',
      'createChallengeSchema',
      'displayTitle',
      'formatNumber',
      'formatProgress',
      'isAllowedEmoji',
      'nextRecordAt',
      'withQueuedRecords',
    ].sort(),
  );
});

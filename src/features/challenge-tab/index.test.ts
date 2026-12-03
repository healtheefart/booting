import * as tab from './index';

it('CTAB: index.ts가 로직과 화면 조각을 공개한다', () => {
  expect(Object.keys(tab).sort()).toEqual(
    [
      'canRecordChallenge',
      'cardView',
      'cardsWakeAt',
      'challengeTabKeys',
      'ChallengeCard',
      'emptyMessage',
      'filterCards',
      'monthDay',
      'recordButtonState',
      'screenStrings',
      'sortCards',
      'startLabel',
      'todayLabel',
      'useCanRecordNow',
      'useChallengeCards',
      'useRefreshOnActive',
    ].sort(),
  );
});

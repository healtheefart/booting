import * as reel from './index';

it('REEL: index.ts가 로직, 합치기 실행기·바, 화면 조각을 공개한다', () => {
  expect(Object.keys(reel).sort()).toEqual(
    [
      'DONE_NOTICE_MS',
      'MergeProgressBar',
      'barStrings',
      'barView',
      'cleanupStaleOnStart',
      'skippedNotice',
      'isDayKey',
      'ReelPlayer',
      'reelStrings',
      'useReel',
      'classifyMergeError',
      'cleanupStaleMergeDirs',
      'createMergeRunner',
      'getMergeRunner',
      'resetMergeJobs',
      'resetMergeJobsSafely',
      'setMergeUser',
      'isHttp403',
      'createJob',
      'createPlayerQueue',
      'formatOverlay',
      'hasReelEntry',
      'isActive',
      'mergeErrorMessage',
      'mergeFileName',
      'mergeJobReducer',
      'mergeRootDir',
      'mergeTempDir',
      'useMergeJobStore',
    ].sort(),
  );
});

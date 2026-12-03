import * as records from './index';

// 네이티브 모듈은 가짜로 바꾼다. index.ts가 공개하는 것만 확인한다.
jest.mock('react-native-vision-camera', () => ({}));
jest.mock('expo-video', () => ({ useVideoPlayer: jest.fn(), VideoView: jest.fn() }));
jest.mock('expo-video-thumbnails', () => ({ getThumbnailAsync: jest.fn() }));
jest.mock('expo-file-system', () => jest.requireActual('./file-system.test-utils').fakeModule);
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: {} }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/src/lib/supabase', () => ({ getSupabase: jest.fn() }));

it('REC: index.ts가 기록 기능의 공개 진입점을 내보낸다', () => {
  expect(Object.keys(records).sort()).toEqual(
    [
      'REJECTED_FALLBACK_MESSAGE',
      'RecordCamera',
      'RecordReview',
      'askRetake',
      'flowReducer',
      'initialFlow',
      'needsLeaveConfirm',
      'STALLED_MESSAGE',
      'blockedUntil',
      'challengeChangedKeys',
      'clearRecordContextCache',
      'clearLastValues',
      'prefillValues',
      'rememberLastValues',
      'useLastValues',
      'clearUploadQueue',
      'isContextExpired',
      'usePrefetchRecordContexts',
      'useRestoreRecordContexts',
      'deleteLocalFile',
      'enqueueRecord',
      'formatWhen',
      'moveVideoIntoQueue',
      'pendingJobRows',
      'recordDeletedKeys',
      'recordKeys',
      'recordStrings',
      'rejectMessage',
      'saveRecord',
      'setUploadUser',
      'uploadStatus',
      'useDeleteRecord',
      'useOnRecordsUploaded',
      'useRecordContext',
      'useUploadJobActions',
      'useUploadJobs',
      'useUploadQueueRunner',
    ].sort(),
  );
});

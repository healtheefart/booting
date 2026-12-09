import * as challenges from './index';

// 화면 조각과 훅이 닿는 모듈은 가짜로 바꾼다. index.ts가 공개하는 것만 확인한다.
jest.mock('rn-emoji-keyboard', () => ({ EmojiKeyboard: jest.fn(), ko: {} }));
jest.mock('@/src/lib/supabase', () => ({ getSupabase: jest.fn() }));

it('CHL: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(challenges).sort()).toEqual(
    [
      'ChallengeEditFields',
      'ChallengeIconBadge',
      'EDIT_MAX_DAYS',
      'EmojiPickerField',
      'IconTitle',
      'RpcError',
      'StepBasics',
      'StepConfirm',
      'StepFields',
      'StepLimit',
      'StepType',
      'WIZARD_STEPS',
      'buildZodSchema',
      'challengeKeys',
      'challengeStrings',
      'challengeTabKey',
      'createChallengeSchema',
      'detailActions',
      'editDraftOf',
      'editErrorMessage',
      'displayTitle',
      'emptyDraft',
      'errorMessage',
      'formatNumber',
      'formatProgress',
      'goalSummary',
      'invalidateAfterUpload',
      'isAllowedEmoji',
      'monthDay',
      'nextRecordAt',
      'normalizeCustomTitle',
      'phaseOf',
      'progressFill',
      'rpcErrorMessage',
      'toEditPatch',
      'toPayload',
      'typeNames',
      'useCanManageChallenge',
      'useChallengeDetail',
      'useCreateChallenge',
      'useDeleteChallenge',
      'useJoinChallenge',
      'useLeaveChallenge',
      'useSetCustomTitle',
      'useUpdateChallenge',
      'validateStep',
      'withQueuedRecords',
    ].sort(),
  );
});

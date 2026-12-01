import * as social from './index';

// 그룹·챌린지 index가 끌어오는 네이티브 저장소는 가짜로 바꾼다(문구 함수만 쓴다).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

it('SOC: index.ts가 순수 로직과 찌르기 버튼·훅, 신고·차단 메뉴·훅을 공개한다', () => {
  expect(Object.keys(social).sort()).toEqual(
    [
      'BlockedMessageRow',
      'CommentSheet',
      'ContentActionsSheet',
      'REPORT_REASONS',
      'hideReportedInCache',
      'reportSchema',
      'reportStrings',
      'blockKeys',
      'blockStrings',
      'isBlockedSender',
      'markBlockedSender',
      'useBlockUser',
      'useBlockedIds',
      'useMyBlocks',
      'useUnblockUser',
      'MessageReactionSheet',
      'MessageSocialRow',
      'useMessageSocial',
      'NudgeButton',
      'REACTIONS',
      'ReactionBar',
      'SocialSection',
      'applyToggle',
      'authorLabel',
      'commentSchema',
      'nudgeButtonState',
      'nudgeCooldownWakeAt',
      'nudgeErrorMessage',
      'nudgeFailureMessage',
      'remainingChars',
      'socialErrorMessage',
      'socialKeys',
      'socialStrings',
      'summarizeReactions',
      'targetFilter',
      'targetKey',
      'toRpcArgs',
      'useNudgeTargets',
      'useSendNudge',
    ].sort(),
  );
});

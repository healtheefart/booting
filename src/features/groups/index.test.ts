import * as groups from './index';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

it('GRP: index.ts가 순수 로직을 공개한다', () => {
  expect(Object.keys(groups).sort()).toEqual(
    [
      'RpcError',
      'decidePendingInvite',
      'errorMessage',
      'groupKeys',
      'groupNameSchema',
      'groupStrings',
      'inviteLink',
      'inviteShareMessage',
      'isGroupGone',
      'isLastMember',
      'leaveConfirmBody',
      'memberDisplayName',
      'rpcErrorMessage',
      'shareInviteViaKakao',
      'useAcceptInvite',
      'useAvatarUrls',
      'useCreateGroup',
      'useCreateInvite',
      'useDeleteGroup',
      'useGroup',
      'useGroupBans',
      'useGroupChallenges',
      'useGroupMembers',
      'useInvitePreview',
      'useKickMember',
      'useLeaveGroup',
      'useMyGroups',
      'useRenameGroup',
      'useTransferOwner',
      'useUnbanMember',
      'usePendingInviteStore',
    ].sort(),
  );
});

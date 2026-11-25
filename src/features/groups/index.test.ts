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
      'memberDisplayName',
      'rpcErrorMessage',
      'useAcceptInvite',
      'useAvatarUrls',
      'useCreateGroup',
      'useCreateInvite',
      'useGroup',
      'useGroupChallenges',
      'useGroupMembers',
      'useInvitePreview',
      'useLeaveGroup',
      'useMyGroups',
      'usePendingInviteStore',
    ].sort(),
  );
});

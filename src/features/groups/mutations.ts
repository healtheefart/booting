import type { QueryClient } from '@tanstack/react-query';
import { groupKeys } from './queryKeys';

// 뮤테이션 옵션(순수). 무효화하는 키: 만들기·수락 → groupKeys.list, 나가기 → groupKeys.group(id) 제거 + list.
export function createGroupOptions(qc: QueryClient, create: (name: string) => Promise<string>) {
  return {
    mutationFn: create,
    onSuccess: () => qc.invalidateQueries({ queryKey: groupKeys.list }),
  };
}

export function createInviteOptions(make: (groupId: string) => Promise<string>) {
  return { mutationFn: make };
}

export function acceptInviteOptions(qc: QueryClient, accept: (code: string) => Promise<string>) {
  return {
    mutationFn: accept,
    onSuccess: () => qc.invalidateQueries({ queryKey: groupKeys.list }),
  };
}

/** 나가면 그 그룹의 캐시를 지우고(GRP-R10) 목록을 다시 읽는다. Realtime 구독은 M2 채팅이 이 키로 정리한다. */
export function leaveGroupOptions(qc: QueryClient, leave: (groupId: string) => Promise<void>) {
  return {
    mutationFn: leave,
    onSuccess: (_data: void, groupId: string) => {
      qc.removeQueries({ queryKey: groupKeys.group(groupId) });
      return qc.invalidateQueries({ queryKey: groupKeys.list });
    },
  };
}

// 그룹 관리(GRP-R12~R15, R20). 바뀐 것을 다시 읽게 키를 무효화한다.
export function renameGroupOptions(qc: QueryClient, rename: (a: { groupId: string; name: string }) => Promise<void>) {
  return {
    mutationFn: rename,
    onSuccess: (_d: void, a: { groupId: string }) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.detail(a.groupId) }),
        qc.invalidateQueries({ queryKey: groupKeys.list }),
      ]),
  };
}

type MemberArgs = { groupId: string; userId: string };

/** 내보내기: 멤버 목록과 내보낸 멤버 목록이 바뀐다 */
export function kickMemberOptions(qc: QueryClient, kick: (a: MemberArgs) => Promise<void>) {
  return {
    mutationFn: kick,
    onSuccess: (_d: void, a: MemberArgs) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.members(a.groupId) }),
        qc.invalidateQueries({ queryKey: groupKeys.bans(a.groupId) }),
      ]),
  };
}

/** 방장 넘기기: 역할 표시가 바뀐다 */
export function transferOwnerOptions(qc: QueryClient, transfer: (a: MemberArgs) => Promise<void>) {
  return {
    mutationFn: transfer,
    onSuccess: (_d: void, a: MemberArgs) => qc.invalidateQueries({ queryKey: groupKeys.members(a.groupId) }),
  };
}

export function deleteGroupOptions(qc: QueryClient, del: (groupId: string) => Promise<void>) {
  return {
    mutationFn: del,
    onSuccess: (_d: void, groupId: string) => {
      qc.removeQueries({ queryKey: groupKeys.group(groupId) });
      return qc.invalidateQueries({ queryKey: groupKeys.list });
    },
  };
}

export function unbanMemberOptions(qc: QueryClient, unban: (a: MemberArgs) => Promise<void>) {
  return {
    mutationFn: unban,
    onSuccess: (_d: void, a: MemberArgs) => qc.invalidateQueries({ queryKey: groupKeys.bans(a.groupId) }),
  };
}

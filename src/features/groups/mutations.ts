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

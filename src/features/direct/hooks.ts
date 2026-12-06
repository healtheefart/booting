import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useMemo } from 'react';

import { sendMessage } from '@/src/features/chat';
import { groupKeys, useMyGroups } from '@/src/features/groups';
import { getSupabase } from '@/src/lib/supabase';

import { sendFirstMessage, type FirstSendResult } from './first-send';
import { ensureDirectRoom, fetchDirectRooms, fetchMutedRoomIds, findDirectRoom } from './queries';
import { directKeys } from './queryKeys';
import { roomTitles } from './room-title';

// 훅은 연결만 한다. 읽기·쓰기는 queries.ts, 키는 queryKeys.ts.

/** 상대와의 열린 1대1 방(GRP-R21). 읽기만 하고, 방은 `ensure()`를 부를 때(첫 보내기) 만든다 */
export function useDirectRoom(otherId: string): { roomId: string | null; ensure(): Promise<string> } {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: directKeys.find(otherId),
    queryFn: () => findDirectRoom(getSupabase(), otherId),
    enabled: otherId !== '',
  });
  return {
    roomId: query.data ?? null,
    ensure: async () => {
      const id = await ensureDirectRoom(getSupabase(), otherId);
      qc.setQueryData(directKeys.find(otherId), id);
      void qc.invalidateQueries({ queryKey: groupKeys.list });
      return id;
    },
  };
}

/**
 * 빈 1대1 방 화면의 보내기(GRP-R21). 부를 때 처음 방을 만들고(ensure) 그 방에 기기에서 만든 id로 저장한다.
 * 같은 id로 다시 보내도 두 번 저장되지 않는다(CHAT-R2와 같은 기준).
 */
export function useFirstSend(otherId: string, myId: string): (body: string) => Promise<FirstSendResult> {
  const room = useDirectRoom(otherId);
  return (body) =>
    sendFirstMessage(body, {
      ensure: room.ensure,
      send: async (roomId, text) => {
        await sendMessage(getSupabase(), { id: randomUUID(), groupId: roomId, senderId: myId, body: text });
      },
    });
}

/** 1대1 방 id들의 상대·닫힘 정보(GRP-R23, R24) */
export function useDirectRooms(myId: string | null, groupIds: readonly string[]) {
  const ids = [...groupIds].sort();
  return useQuery({
    queryKey: directKeys.rooms(ids),
    queryFn: () => fetchDirectRooms(getSupabase(), myId ?? '', ids),
    enabled: myId !== null && ids.length > 0,
  });
}

/** 내가 채팅 알림을 끈 방 id(CHAT-R17). 내 멤버 행만 읽는다 */
export const useMutedRoomIds = (myId: string | null) =>
  useQuery({
    queryKey: directKeys.muted,
    queryFn: () => fetchMutedRoomIds(getSupabase(), myId ?? ''),
    enabled: myId !== null,
  });

/** 방 id → 보일 이름(GRP-R24). 챌린지 탭·내 기록의 그룹 이름 칸(1대1 방에서 null)을 채운다 */
export function useRoomTitles(myId: string | null): Record<string, string> {
  const groups = useMyGroups().data;
  const directIds = (groups ?? []).filter((g) => g.kind === 'direct').map((g) => g.id);
  const info = useDirectRooms(myId, directIds).data;
  return useMemo(() => roomTitles(groups ?? [], info ?? {}), [groups, info]);
}

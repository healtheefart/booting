import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useMemo } from 'react';

import { sendMessage } from '@/src/features/chat';
import { groupKeys, useMyGroups } from '@/src/features/groups';
import { getSupabase } from '@/src/lib/supabase';

import { createFirstSender, type FirstSender } from './first-send';
import {
  ensureDirectRoom,
  fetchDirectRooms,
  fetchMutedRoomIds,
  fetchPartnerProfile,
  findDirectRoom,
  setDirectRoomName,
} from './queries';
import { directKeys } from './queryKeys';
import { roomTitles } from './room-title';

// 훅은 연결만 한다. 읽기·쓰기는 queries.ts, 키는 queryKeys.ts.

/**
 * 상대와의 열린 1대1 방(GRP-R21). 읽기만 하고, 방은 `ensure()`를 부를 때(첫 보내기) 만든다.
 * ensure는 find 캐시를 채우지 않는다: 채우면 첫 메시지를 다 보내기 전에 화면이 방으로 옮겨 간다(첫 보내기 성공 뒤 useFirstSend가 채운다).
 */
export function useDirectRoom(otherId: string): { roomId: string | null; ensure(): Promise<string> } {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: directKeys.find(otherId),
    queryFn: () => findDirectRoom(getSupabase(), otherId),
    enabled: otherId !== '',
  });
  return {
    roomId: query.data ?? null,
    ensure: () => ensureRoom(qc, otherId),
  };
}

/** 방을 열거나 만들고, 새 방이 그룹 탭 목록에 보이게 다시 읽는다. find 캐시는 채우지 않는다 */
async function ensureRoom(qc: QueryClient, otherId: string): Promise<string> {
  const id = await ensureDirectRoom(getSupabase(), otherId);
  void qc.invalidateQueries({ queryKey: groupKeys.list });
  return id;
}

/**
 * 빈 1대1 방 화면의 보내기 흐름(GRP-R21). 부를 때 처음 방을 만들고(ensure) 그 방에 기기에서 만든 id로 저장한다.
 * 글 하나에 id 하나라 실패 뒤 다시 보내도 두 번 저장되지 않는다(CHAT-R2와 같은 기준).
 * 보내기에 성공해야 find 캐시를 채우고 `open`으로 한 번만 옮긴다. 실패하면 옮기지 않는다.
 */
export function useFirstSend(otherId: string, myId: string, open: (roomId: string) => void): FirstSender {
  const qc = useQueryClient();
  // 화면이 다시 그려져도 같은 흐름(보내는 중·글의 id)을 잇는다
  return useMemo(
    () =>
      createFirstSender({
        ensure: () => ensureRoom(qc, otherId),
        send: async (roomId, text, id) => {
          await sendMessage(getSupabase(), { id, groupId: roomId, senderId: myId, body: text });
        },
        newId: randomUUID,
        open: (roomId) => {
          qc.setQueryData(directKeys.find(otherId), roomId);
          open(roomId);
        },
      }),
    [otherId, myId, open, qc],
  );
}

/** 빈 1대1 방 화면의 상대 프로필(이름·사진). 같은 그룹 사람만 보인다(public_profiles). 보이지 않으면 null */
export const useDirectPartner = (otherId: string, enabled: boolean) =>
  useQuery({
    queryKey: directKeys.partner(otherId),
    queryFn: () => fetchPartnerProfile(getSupabase(), otherId),
    enabled: enabled && otherId !== '',
  });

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

/** 내 1대1 방 이름 저장·지우기(GRP-R22). 성공하면 방 정보(이름이 든 곳)를 다시 읽는다 */
export function useSetDirectRoomName(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string | null) => setDirectRoomName(getSupabase(), groupId, name),
    onSuccess: () => qc.invalidateQueries({ queryKey: directKeys.roomsAll }),
  });
}

import { chatStrings } from '@/src/features/chat';
import { memberDisplayName } from '@/src/features/groups';
import { socialStrings } from '@/src/features/social';

import type { DirectRoomInfo } from './queries';

// 방 이름(GRP-R24): 그룹은 그룹 이름, 1대1 방은 내가 정한 방 이름(GRP-R22), 없으면 상대 이름.
// 상대가 나갔으면 "<상대 이름> (나감)"(GRP-R16), 탈퇴했으면 "탈퇴한 사용자"(SOC-R13). 이때는 내 방 이름을 숨긴다(2026-12-09 결정).

export type RoomPartner = { nickname: string; left: boolean; deleted: boolean };

export function roomTitle(room: {
  kind: 'group' | 'direct';
  name: string | null;
  partner?: RoomPartner;
  /** 내가 정한 1대1 방 이름(본인만 읽음). 없으면 null */
  myName?: string | null;
}): string {
  if (room.kind === 'group') return room.name ?? '';
  const p = room.partner;
  if (!p) return ''; // 상대 정보를 아직 읽지 못함
  if (p.deleted) return socialStrings.withdrawnAuthor;
  if (!p.left && room.myName) return room.myName;
  return memberDisplayName({ nickname: p.nickname, left_at: p.left ? 'left' : null });
}

/** 1대1 방 정보 → roomTitle의 partner. 닉네임을 볼 수 없으면 대체 이름 */
export function directPartner(info: DirectRoomInfo | undefined): RoomPartner | undefined {
  if (!info) return undefined;
  return {
    nickname: memberDisplayName({ nickname: info.nickname, left_at: null }),
    left: info.left,
    deleted: info.deleted,
  };
}

/** 방과 (1대1 방이면) 그 정보 → 보일 이름. 화면은 이것을 쓴다 */
export function directRoomTitle(
  room: { kind: 'group' | 'direct'; name: string | null },
  info: DirectRoomInfo | undefined,
): string {
  const partner = directPartner(info);
  return roomTitle({ kind: room.kind, name: room.name, myName: info?.myName ?? null, ...(partner ? { partner } : {}) });
}

/** 방 id → 보일 이름. 챌린지 탭·내 기록처럼 그룹 이름 칸이 1대1 방에서 null인 곳에 넘긴다 */
export function roomTitles(
  rooms: readonly { id: string; kind: 'group' | 'direct'; name: string | null }[],
  info: Readonly<Record<string, DirectRoomInfo>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rooms) {
    out[r.id] = directRoomTitle(r, info[r.id]);
  }
  return out;
}

/**
 * 빈 1대1 방 화면 제목(GRP-R21). 넘겨받은 이름 → 읽은 상대 닉네임 → "알 수 없는 사용자".
 * profile: undefined는 읽는 중(빈 칸), null은 볼 수 없는 상대.
 */
export function emptyRoomTitle(
  param: string | undefined,
  profile: { nickname: string | null } | null | undefined,
): string {
  if (param) return param;
  if (profile === undefined) return '';
  return profile?.nickname ?? chatStrings.unknownSender;
}

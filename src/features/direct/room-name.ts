import { directStrings } from './strings';

// 나만 보는 1대1 방 이름 입력(GRP-R22). 앱 검사는 편의용이고 DB(set_direct_room_name)가 다시 판정한다.
const MAX = 20;

export type RoomNameInput = { ok: true; name: string | null } | { ok: false; message: string };

/** 입력 → 저장할 이름. 앞뒤 공백을 빼고, 비면 null(지움, 다시 상대 이름), 21자 이상은 거부 */
export function roomNameInput(raw: string): RoomNameInput {
  const name = raw.trim();
  if (name === '') return { ok: true, name: null };
  if ([...name].length > MAX) return { ok: false, message: directStrings.roomNameInvalid };
  return { ok: true, name };
}

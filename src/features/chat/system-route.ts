import type { ChatMessage } from './message-cache';

// 안내(system) 메시지를 눌렀을 때 갈 화면(CHAT-R6).
// 기록 소식은 그 기록의 하루 영상으로, 챌린지 안내는 챌린지 상세로 간다. 입장·나가기·방장 안내는 이동하지 않는다.

export type SystemRecordRef = { challenge_id: string; user_id: string; day_key: string };

/** `rec`는 `ref_id`로 찾은 기록. 지워졌거나 영상이 만료돼 없으면 null이고, 그때는 이동하지 않는다. */
export function systemMessageRoute(m: ChatMessage, rec?: SystemRecordRef | null): string | null {
  if (m.type !== 'system') return null;
  if (m.ref_type === 'record') {
    return rec ? `/challenge/${rec.challenge_id}/reel/${rec.user_id}/${rec.day_key}` : null;
  }
  if (m.ref_type === 'challenge' && m.ref_id) return `/challenge/${m.ref_id}`;
  return null;
}

/** 눌러서 이동할 수 있는 안내 메시지인가(기록 소식·챌린지 안내이고 대상 id가 있음). 화면이 버튼으로 그릴지 정한다. */
export function isSystemOpenable(m: ChatMessage): boolean {
  return m.type === 'system' && m.ref_id !== null && (m.ref_type === 'record' || m.ref_type === 'challenge');
}

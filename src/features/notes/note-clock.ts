import { useEffect, useState } from 'react';

import type { NoteDetail } from './queries';

// 쪽지 표시 시각(CHAT-R16, NOTE-R7). 보이는 쪽지 중 아직 답을 기다리는 가장 가까운 만료 시각에 한 번만 다시 그린다.
// 타이머는 늘 하나(setTimeout)이고 주기적으로 깨우지 않는다(폴링 없음). 실제 답장 거부는 DB가 판정한다.

/** 아직 답하지 않은 받는 사람이 있는 쪽지 중 now 뒤에 오는 가장 가까운 만료 시각(ms). 없으면 null */
export function nextNoteExpiry(details: readonly (NoteDetail | undefined)[], now: Date): number | null {
  let next: number | null = null;
  for (const d of details) {
    if (!d || !d.recipients.some((r) => r.repliedAt === null)) continue;
    const at = Date.parse(d.expiresAt);
    if (at > now.getTime() && (next === null || at < next)) next = at;
  }
  return next;
}

/** 쪽지 상태를 그릴 때 쓰는 지금 시각. 가장 가까운 만료 시각이 되면 바뀐다 */
export function useNoteNow(details: readonly (NoteDetail | undefined)[]): Date {
  const [now, setNow] = useState(() => new Date());
  const next = nextNoteExpiry(details, now);
  useEffect(() => {
    if (next === null) return;
    const timer = setTimeout(() => setNow(new Date()), Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
    // now가 바뀌면(일찍 깨어남 포함) 다시 잰다
  }, [next, now]);
  return now;
}

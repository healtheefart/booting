// 메시지 보낸 시각 표시(CHAT-R9). 시간 기준은 KST 하나다(core-beliefs 12).

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** '오전 9:12', '오후 12:00' */
export function formatMessageTime(iso: string): string {
  const k = new Date(Date.parse(iso) + KST_OFFSET_MS);
  const h = k.getUTCHours();
  const m = k.getUTCMinutes();
  const meridiem = h < 12 ? '오전' : '오후';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${meridiem} ${hour12}:${String(m).padStart(2, '0')}`;
}

import { careStrings } from './strings';
import type { CareListRow } from './types';

// 상세·보내기 화면의 판단(순수). 최종 판정은 RPC가 한다(core-beliefs 7).

export type CareDetailActions = {
  canAcknowledge: boolean;
  canStop: boolean;
  canResume: boolean;
  canCancel: boolean;
};

/**
 * 상세 화면 버튼.
 * - 받은 것: 확인 전이고 다시 알리는 중이거나 미확인이면 확인(미확인 뒤 늦은 확인 허용, CARE-R4).
 *   그만 받는 중이면 다시 받기, 아니면 그만 받기(CARE-R9, R17).
 * - 보낸 것: 다시 알리는 중일 때만 취소(CARE-R18).
 */
export function careDetailActions({
  row,
  stopped,
}: {
  row: Pick<CareListRow, 'role' | 'status' | 'acknowledged_at'>;
  stopped: boolean;
}): CareDetailActions {
  if (row.role === 'sent') {
    return { canAcknowledge: false, canStop: false, canResume: false, canCancel: row.status === 'sending' };
  }
  return {
    canAcknowledge: (row.status === 'sending' || row.status === 'missed') && row.acknowledged_at === null,
    canStop: !stopped,
    canResume: stopped,
    canCancel: false,
  };
}

/** care_already_sending 안내용: 이 그룹 목록에서 그 사람에게 내가 보내 다시 알리는 중인 챙겨주기 id(CARE-R16). */
export function findSendingTo(rows: CareListRow[], receiverId: string): string | null {
  const row = rows.find((r) => r.role === 'sent' && r.receiver_id === receiverId && r.status === 'sending');
  return row ? row.reminder_id : null;
}

// DB nickname_of()와 같은 대체 이름.
const UNKNOWN_NICKNAME = careStrings.common.unknownName;

/** 받는 사람으로 고를 수 있는 멤버: 나와 나간 멤버를 뺀다(CARE-R1). */
export function careReceiverOptions(
  members: { user_id: string; nickname: string | null; left_at: string | null }[],
  myId: string,
): { id: string; name: string }[] {
  return members
    .filter((m) => m.user_id !== myId && m.left_at === null)
    .map((m) => ({ id: m.user_id, name: m.nickname ?? UNKNOWN_NICKNAME }));
}

/** 간격·횟수 입력란 글자를 숫자로. 비었으면 NaN이라 스키마가 범위 오류로 막는다(CARE-R12). */
export function parseCount(text: string): number {
  const digits = text.replace(/[^0-9]/g, '');
  return digits === '' ? Number.NaN : Number(digits);
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad2 = (n: number) => String(n).padStart(2, '0');

/** 보낸 때 표기(KST): "11월 27일 10:05". 지난 시각을 보여 줄 뿐 일정이 아니다(ADR-0022). */
export function formatSentAt(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const k = new Date(t + KST_OFFSET_MS);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${pad2(k.getUTCHours())}:${pad2(k.getUTCMinutes())}`;
}

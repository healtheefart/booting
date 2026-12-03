import { CARE_LIMITS, careStrings } from './strings';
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

/** 닉네임을 볼 수 없을 때의 대체 이름(DB nickname_of()와 같다). 목록·상세·보내기가 함께 쓴다. */
export function nicknameOrUnknown(nickname: string | null | undefined): string {
  return nickname ?? careStrings.common.unknownName;
}

/** 받는 사람으로 고를 수 있는 멤버: 나와 나간 멤버를 뺀다(CARE-R1). */
export function careReceiverOptions(
  members: { user_id: string; nickname: string | null; left_at: string | null }[],
  myId: string,
): { id: string; name: string }[] {
  return members
    .filter((m) => m.user_id !== myId && m.left_at === null)
    .map((m) => ({ id: m.user_id, name: nicknameOrUnknown(m.nickname) }));
}

/** 간격·횟수가 둘 다 허용 범위(1~60분, 1~10회)일 때만 다시 알리기 미리보기를 보여 준다(CARE-R12). */
export function repeatPreviewOk(intervalMin: number, maxRepeats: number): boolean {
  const inRange = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
  return inRange(intervalMin, CARE_LIMITS.intervalMax) && inRange(maxRepeats, CARE_LIMITS.repeatsMax);
}

/** 간격·횟수 입력란 글자를 숫자로. 비었으면 NaN이라 스키마가 범위 오류로 막는다(CARE-R12). */
export function parseCount(text: string): number {
  const digits = text.replace(/[^0-9]/g, '');
  return digits === '' ? Number.NaN : Number(digits);
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad2 = (n: number) => String(n).padStart(2, '0');

/** 보낸 때 표기(KST, 12시간제): "11월 27일 오전 10:05". 지난 시각을 보여 줄 뿐 일정이 아니다(ADR-0022). */
export function formatSentAt(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const k = new Date(t + KST_OFFSET_MS);
  const hour = k.getUTCHours();
  const period = hour < 12 ? '오전' : '오후';
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${period} ${hour % 12 || 12}:${pad2(k.getUTCMinutes())}`;
}

type ShowNotice = (message: string, tone: 'info', options: { onDismiss: () => void }) => void;

/**
 * 보낸 뒤 처리(CARE-R13). 받지 못할 수 있으면 같은 안내("보냈어요" + "알림을 받지 못할 수 있어요")를
 * 확인이 필요한 화면 안 안내로 보이고, 확인한 뒤에 닫는다. 아니면 바로 닫는다.
 */
export function finishSend(
  result: { mayNotReceive: boolean },
  { show, onClose }: { show: ShowNotice; onClose: () => void },
): void {
  if (!result.mayNotReceive) {
    onClose();
    return;
  }
  const s = careStrings.send;
  show(`${s.sentTitle}\n${s.mayNotReceive}`, 'info', { onDismiss: onClose });
}

/**
 * 한 번만 부르는 함수. 보낸 뒤 안내(화면을 막지 않음)가 떠 있는 동안 [닫기]·뒤로 가기를 누르고
 * 안내도 확인하면 닫기가 두 번 불려 그룹 화면까지 빠져나가는 것을 막는다(CARE-R13).
 */
export function onceOnly(fn: () => void): () => void {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    fn();
  };
}

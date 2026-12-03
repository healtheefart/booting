// 다른 기능의 내부를 import하지 않으려고 기본 문구를 여기에 둔다(groups/errors와 같은 문구).
const UNKNOWN_ERROR_MESSAGE = '잠시 뒤에 다시 해 주세요.';

// 챙겨주기 RPC 오류 코드(P0001 message)를 쉬운 한국어로 바꾼다.
const MESSAGES: Record<string, string> = {
  care_not_member: '같은 그룹 멤버에게만 보낼 수 있어요',
  care_self_receiver: '나에게는 보낼 수 없어요',
  care_not_found: '챙겨주기를 찾을 수 없어요',
  care_not_receiver: '받는 사람만 확인할 수 있어요',
  care_stopped: '이 사람은 챙겨주기를 그만 받기로 했어요',
  care_closed: '이미 끝난 챙겨주기예요',
  care_already_sending: '이 사람에게 보낸 챙겨주기가 아직 다시 알리는 중이에요',
  care_not_sender: '보낸 사람만 취소할 수 있어요',
  care_too_soon: '같은 사람에게는 10분에 한 번만 보낼 수 있어요',
  care_daily_limit: '같은 사람에게는 하루에 10번까지 보낼 수 있어요',
};

export function careErrorMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(MESSAGES, code) ? (MESSAGES[code] as string) : UNKNOWN_ERROR_MESSAGE;
}

/** 챙겨주기 RPC가 던진 P0001 오류. message가 곧 오류 코드다. */
export class CareRpcError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'CareRpcError';
    this.code = code;
  }
}

/** 어떤 오류든 화면에 보여 줄 한국어 문구로 바꾼다(네트워크 오류 등은 기본 문구). */
export function careErrorText(e: unknown): string {
  return e instanceof CareRpcError ? careErrorMessage(e.code) : UNKNOWN_ERROR_MESSAGE;
}

/** 특정 RPC 오류 코드인지(예: care_already_sending이면 보낸 챙겨주기로 안내한다, CARE-R16). */
export function isCareError(e: unknown, code: string): boolean {
  return e instanceof CareRpcError && e.code === code;
}

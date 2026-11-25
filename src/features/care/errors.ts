// 다른 기능의 내부를 import하지 않으려고 기본 문구를 여기에 둔다(groups/errors와 같은 문구).
const UNKNOWN_ERROR_MESSAGE = '잠시 후 다시 시도해 주세요';

// 챙겨주기 RPC 오류 코드(P0001 message)를 쉬운 한국어로 바꾼다.
const MESSAGES: Record<string, string> = {
  care_not_member: '같은 그룹 멤버에게만 보낼 수 있어요',
  care_self_receiver: '나에게는 보낼 수 없어요',
  care_not_found: '챙겨주기를 찾을 수 없어요',
  care_not_receiver: '받는 사람만 할 수 있어요',
  care_not_pending: '이미 처리된 요청이에요',
  care_not_active: '진행 중인 챙겨주기가 아니에요',
  care_instance_closed: '이미 끝난 알림이에요',
};

export function careErrorMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(MESSAGES, code) ? (MESSAGES[code] as string) : UNKNOWN_ERROR_MESSAGE;
}

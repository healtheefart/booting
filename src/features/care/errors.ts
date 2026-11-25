// 다른 기능의 내부를 import하지 않으려고 기본 문구를 여기에 둔다(groups/errors와 같은 문구).
const UNKNOWN_ERROR_MESSAGE = '잠시 후 다시 시도해 주세요';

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

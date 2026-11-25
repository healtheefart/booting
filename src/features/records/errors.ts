// 기록 INSERT·Storage 오류 코드(P0001 message)를 한국어 문구로 바꾼다(REC-R7, R13, R14).
// 대기열 작업이 영구 실패(rejected)하면 `rejectCode`가 이 코드다. 이유를 알리고 삭제를 안내한다.
const DELETE_HINT = '이 기록은 삭제해 주세요';

const MESSAGES: Record<string, string> = {
  record_limit_reached: `이 챌린지의 기록 횟수를 넘었어요. ${DELETE_HINT}`,
  daily_cap_reached: `하루에 남길 수 있는 기록 30개를 넘었어요. ${DELETE_HINT}`,
  invalid_values: `입력한 내용이 챌린지 규칙과 달라요. ${DELETE_HINT}`,
  not_participant: `이 챌린지에 참여하고 있지 않아요. ${DELETE_HINT}`,
  challenge_not_active: `챌린지 기간이 아니에요. ${DELETE_HINT}`,
  challenge_ended: `이미 끝난 챌린지예요. ${DELETE_HINT}`,
  record_too_old: `찍은 지 24시간이 지나서 올릴 수 없어요. ${DELETE_HINT}`,
  record_in_future: `기기 시각이 맞지 않아요. 시간을 확인한 뒤 다시 찍어 주세요. ${DELETE_HINT}`,
  invalid_media_path: `영상 정보가 맞지 않아요. ${DELETE_HINT}`,
  not_member: `이 그룹의 멤버가 아니에요. ${DELETE_HINT}`,
};

/** 코드가 없거나 모르는 영구 실패(예: 권한 거부 403) */
export const REJECTED_FALLBACK_MESSAGE = `서버가 이 기록을 받지 않았어요. ${DELETE_HINT}`;

/** 올리다가 잠시 멈춘(stalled) 기록에 보여 줄 문구 */
export const STALLED_MESSAGE = '인터넷이 불안정해서 올리지 못했어요. 다시 시도하거나 삭제해 주세요';

export function rejectMessage(code: string | undefined): string {
  if (code !== undefined && Object.prototype.hasOwnProperty.call(MESSAGES, code)) return MESSAGES[code] as string;
  return REJECTED_FALLBACK_MESSAGE;
}

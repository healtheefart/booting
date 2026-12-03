// 소셜 오류 문구. 같은 문구는 이 파일 한 곳에만 둔다.
export const COMMENT_INVALID = '댓글은 1~300자로 써 주세요';
const FALLBACK = '잠시 뒤에 다시 해 주세요.';

const MESSAGES: Record<string, string> = {
  invalid_target: '이 항목에는 남길 수 없어요',
  not_member: '그룹 멤버만 남길 수 있어요',
  invalid_reaction: FALLBACK,
  invalid_comment: COMMENT_INVALID,
  not_author: '내 댓글만 지울 수 있어요',
};

export function socialErrorMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(MESSAGES, code) ? MESSAGES[code]! : FALLBACK;
}

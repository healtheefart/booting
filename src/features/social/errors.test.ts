import { socialErrorMessage } from './errors';

it('SOC-R2/R4: 오류 코드별 문구', () => {
  expect(socialErrorMessage('invalid_target')).toBe('이 항목에는 남길 수 없어요');
  expect(socialErrorMessage('not_member')).toBe('그룹 멤버만 남길 수 있어요');
  expect(socialErrorMessage('invalid_comment')).toBe('댓글은 1~300자로 써 주세요');
  expect(socialErrorMessage('invalid_reaction')).toBe('잠시 후 다시 시도해 주세요');
  expect(socialErrorMessage('not_author')).toBe('내 댓글만 지울 수 있어요');
  expect(socialErrorMessage('boom')).toBe('잠시 후 다시 시도해 주세요');
});

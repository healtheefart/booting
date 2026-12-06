import { socialErrorMessage } from './errors';

it('SOC-R1/R4: 오류 코드별 문구', () => {
  expect(socialErrorMessage('invalid_target')).toBe('이 항목에는 남길 수 없어요');
  expect(socialErrorMessage('not_member')).toBe('그룹 멤버만 남길 수 있어요');
  expect(socialErrorMessage('invalid_reaction')).toBe('잠시 뒤에 다시 해 주세요.');
  expect(socialErrorMessage('boom')).toBe('잠시 뒤에 다시 해 주세요.');
});

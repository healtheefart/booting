import { emptyMessage } from './strings';

describe('emptyMessage', () => {
  it('CTAB-R10: 형식별 빈 문구', () => {
    expect(emptyMessage('budget')).toBe('진행 중인 예산형 챌린지가 없어요');
    expect(emptyMessage('proof')).toBe('진행 중인 인증형 챌린지가 없어요');
    expect(emptyMessage('accumulate')).toBe('진행 중인 누적형 챌린지가 없어요');
  });

  it('CTAB-R7: 전체가 비었으면 그룹에서 만들거나 참여하라는 안내', () => {
    expect(emptyMessage('all')).toBe('참여 중인 챌린지가 없어요. 그룹에서 챌린지를 만들거나 참여해 보세요.');
  });
});

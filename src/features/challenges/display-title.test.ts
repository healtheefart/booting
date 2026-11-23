import { displayTitle } from './display-title';

describe('displayTitle', () => {
  const c = { title: '헬스 30일' };

  it('CHL-R13: 내 화면에서 내 제목이 있으면 내 제목', () => {
    expect(displayTitle(c, { custom_title: '나의 헬스' })).toBe('나의 헬스');
  });

  it('CHL-R13: 내 제목이 없으면 기본 제목', () => {
    expect(displayTitle(c, { custom_title: null })).toBe('헬스 30일');
  });

  it('CHL-R13: 그룹·타인 화면(참여 정보 없음)은 기본 제목', () => {
    expect(displayTitle(c)).toBe('헬스 30일');
    expect(displayTitle(c, null)).toBe('헬스 30일');
  });
});

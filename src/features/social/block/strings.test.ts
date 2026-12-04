import { blockStrings } from './strings';

describe('blockStrings', () => {
  it('#249: 차단 목록 화면 닫기는 그 화면 이름으로 읽고, 차단 메뉴 닫기와 다르다', () => {
    expect(blockStrings.listCloseLabel).toBe('차단 목록 닫기');
    expect(blockStrings.listCloseLabel).not.toBe(blockStrings.closeLabel);
  });
});

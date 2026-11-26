import { careKeys } from './queryKeys';

describe('careKeys', () => {
  it('CARE-R7: 목록과 상세 키', () => {
    expect(careKeys.list('g1')).toEqual(['care', 'list', 'g1']);
    expect(careKeys.detail('r1')).toEqual(['care', 'detail', 'r1']);
  });

  it('CARE-R4: 전체 키는 모든 챙겨주기 키의 앞부분', () => {
    expect(careKeys.all).toEqual(['care']);
    for (const key of [
      careKeys.list('g1'),
      careKeys.detail('r1'),
      careKeys.stopped('g1', 's1'),
      careKeys.reachable('g1', 'u1'),
    ])
      expect(key.slice(0, 1)).toEqual([...careKeys.all]);
  });

  it('CARE-R9/R17: 그만 받는 중 키는 그룹과 보호자로 나뉜다', () => {
    expect(careKeys.stopped('g1', 's1')).toEqual(['care', 'stopped', 'g1', 's1']);
  });

  it('CARE-R13: 받을 수 있는지 키는 그룹과 받는 사람으로 나뉜다', () => {
    expect(careKeys.reachable('g1', 'u1')).toEqual(['care', 'reachable', 'g1', 'u1']);
  });
});

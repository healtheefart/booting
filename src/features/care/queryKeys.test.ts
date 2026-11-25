import { careKeys } from './queryKeys';

describe('careKeys', () => {
  it('CARE-R7: 목록과 상세 키', () => {
    expect(careKeys.list('g1')).toEqual(['care', 'list', 'g1']);
    expect(careKeys.detail('r1')).toEqual(['care', 'detail', 'r1']);
  });
});

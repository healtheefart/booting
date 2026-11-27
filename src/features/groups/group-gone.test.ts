import { RpcError } from './errors';
import { isGroupGone } from './group-gone';

describe('isGroupGone', () => {
  it('GRP-R14: 조회가 0행(null)이면 지워진 그룹', () => {
    expect(isGroupGone(null, null)).toBe(true);
  });

  it('GRP-R14: not_member 오류도 지워진 그룹', () => {
    expect(isGroupGone(new RpcError('not_member'), undefined)).toBe(true);
  });

  it('GRP-R14: 네트워크 오류·다른 코드는 지워진 것이 아니다', () => {
    expect(isGroupGone(new Error('Network request failed'), null)).toBe(false);
    expect(isGroupGone(new RpcError('not_owner'), undefined)).toBe(false);
  });

  it('GRP-R14: 그룹이 읽히면 지워진 것이 아니다', () => {
    expect(isGroupGone(null, { id: 'g' })).toBe(false);
    expect(isGroupGone(undefined, undefined)).toBe(false);
  });
});

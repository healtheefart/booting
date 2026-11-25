import { decidePendingInvite } from './pending-resume';

describe('decidePendingInvite', () => {
  it('GRP-R6: 로그인·온보딩을 마쳤고 기억한 코드가 있으면 참여 화면 경로를 돌려준다', () => {
    expect(decidePendingInvite({ route: 'tabs', pendingCode: 'abc', pathname: '/' })).toBe('/invite/abc');
  });

  it('GRP-R6: 아직 로그인·온보딩 전이면 기다린다', () => {
    expect(decidePendingInvite({ route: 'login', pendingCode: 'abc', pathname: '/' })).toBeNull();
    expect(decidePendingInvite({ route: 'onboarding', pendingCode: 'abc', pathname: '/' })).toBeNull();
  });

  it('GRP-R6: 코드가 없거나 이미 초대 화면이면 아무것도 하지 않는다', () => {
    expect(decidePendingInvite({ route: 'tabs', pendingCode: null, pathname: '/' })).toBeNull();
    expect(decidePendingInvite({ route: 'tabs', pendingCode: 'abc', pathname: '/invite/abc' })).toBeNull();
  });
});

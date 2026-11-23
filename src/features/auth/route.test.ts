import { isOnboarded, resolveRoute } from './route';

const done = { nickname: '엄마', age_confirmed_at: '2026-11-23T00:00:00Z' };

describe('isOnboarded', () => {
  it('AUTH-R3/R11: 닉네임과 만 14세 확인이 모두 있어야 온보딩 완료', () => {
    expect(isOnboarded(done)).toBe(true);
    expect(isOnboarded({ nickname: null, age_confirmed_at: done.age_confirmed_at })).toBe(false);
    expect(isOnboarded({ nickname: '엄마', age_confirmed_at: null })).toBe(false);
    expect(isOnboarded(null)).toBe(false);
  });
});

describe('resolveRoute', () => {
  it('AUTH-R8: 세션이 없으면 login', () => {
    expect(resolveRoute({ hasSession: false, profile: done })).toBe('login');
  });

  it('AUTH-R3: 세션은 있고 프로필이 막 만들어졌으면 onboarding', () => {
    expect(resolveRoute({ hasSession: true, profile: { nickname: null, age_confirmed_at: null } })).toBe('onboarding');
    expect(resolveRoute({ hasSession: true, profile: null })).toBe('onboarding');
  });

  it('AUTH-R11: 만 14세 확인이 없으면 onboarding', () => {
    expect(resolveRoute({ hasSession: true, profile: { nickname: '엄마', age_confirmed_at: null } })).toBe(
      'onboarding',
    );
  });

  it('AUTH-R8: 온보딩을 마친 세션은 tabs', () => {
    expect(resolveRoute({ hasSession: true, profile: done })).toBe('tabs');
  });
});

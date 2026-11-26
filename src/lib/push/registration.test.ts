import { registrationAction } from './registration';

describe('registrationAction', () => {
  it('AUTH-R7: 저장값과 같으면 none, 다르면 register(previous = 저장값), 현재 null이면 none', () => {
    const a = 'ExponentPushToken[a]';
    const b = 'ExponentPushToken[b]';
    expect(registrationAction(a, a)).toEqual({ kind: 'none' });
    expect(registrationAction(a, b)).toEqual({ kind: 'register', token: b, previous: a });
    expect(registrationAction(null, b)).toEqual({ kind: 'register', token: b, previous: null });
    expect(registrationAction(a, null)).toEqual({ kind: 'none' });
    expect(registrationAction(null, null)).toEqual({ kind: 'none' });
  });
});

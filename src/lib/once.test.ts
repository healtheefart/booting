import { once } from './once';

describe('once', () => {
  it('처음 부를 때만 만들고 같은 값을 돌려준다', () => {
    const factory = jest.fn(() => ({ n: 1 }));
    const get = once(factory);
    expect(factory).not.toHaveBeenCalled();
    expect(get()).toBe(get());
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('값이 undefined여도 다시 만들지 않는다', () => {
    const factory = jest.fn(() => undefined);
    const get = once(factory);
    get();
    get();
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

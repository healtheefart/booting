import { createReadThrottle, formatUnread } from './unread';

describe('formatUnread', () => {
  it("CHAT-R12: 0 → '', 99 → '99', 100 → '99+'", () => {
    expect(formatUnread(0)).toBe('');
    expect(formatUnread(-1)).toBe('');
    expect(formatUnread(1)).toBe('1');
    expect(formatUnread(99)).toBe('99');
    expect(formatUnread(100)).toBe('99+');
    expect(formatUnread(1234)).toBe('99+');
  });
});

describe('createReadThrottle', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const setup = (fail = false) => {
    const markRead = jest.fn(() => (fail ? Promise.reject(new Error('net')) : Promise.resolve()));
    const throttle = createReadThrottle(markRead, () => Date.now());
    return { markRead, throttle };
  };

  it('CHAT-R12: 2초 안 3번 touch는 처음 1번 + 5초 뒤 1번', async () => {
    const { markRead, throttle } = setup();
    throttle.touch();
    expect(markRead).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    throttle.touch();
    jest.advanceTimersByTime(1000);
    throttle.touch();
    expect(markRead).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(2999);
    expect(markRead).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(markRead).toHaveBeenCalledTimes(2);

    // 더 밀린 것이 없으면 더 부르지 않는다
    jest.advanceTimersByTime(10_000);
    expect(markRead).toHaveBeenCalledTimes(2);
    // 5초가 지난 뒤의 touch는 바로 부른다
    throttle.touch();
    expect(markRead).toHaveBeenCalledTimes(3);
    // 밀린 것이 없으면 flush는 부르지 않는다
    await throttle.flush();
    expect(markRead).toHaveBeenCalledTimes(3);
  });

  it('CHAT-R12: 끝에 flush하면 밀린 1번을 바로 보냄', async () => {
    const { markRead, throttle } = setup();
    throttle.touch();
    jest.advanceTimersByTime(1000);
    throttle.touch();
    await throttle.flush();
    expect(markRead).toHaveBeenCalledTimes(2);
    // flush가 예약을 지웠으니 5초 뒤에 또 부르지 않는다
    jest.advanceTimersByTime(10_000);
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it('CHAT-R12: mark_read가 실패하면 끝의 flush에서 다시 보냄', async () => {
    const { markRead, throttle } = setup(true);
    throttle.touch();
    // 실패가 처리될 때까지 기다린다
    await Promise.resolve();
    await Promise.resolve();
    await throttle.flush();
    expect(markRead).toHaveBeenCalledTimes(2);
  });
});

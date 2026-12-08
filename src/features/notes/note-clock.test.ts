import { nextNoteExpiry, useNoteNow } from './note-clock';
import type { NoteDetail } from './queries';

let mockNow: Date = new Date(0);
const mockSetNow = jest.fn((v: Date) => {
  mockNow = v;
});
let mockCleanup: (() => void) | void;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: () => [mockNow, mockSetNow],
  useEffect: (fn: () => (() => void) | void) => {
    mockCleanup = fn();
  },
}));

const T0 = Date.parse('2026-12-08T00:00:00Z');
const HOUR = 3_600_000;

const detail = (id: string, expiresInMs: number, repliedAt: string | null = null): NoteDetail => ({
  id,
  senderId: 'other',
  audience: 'direct',
  expiresAt: new Date(T0 + expiresInMs).toISOString(),
  body: '쪽지',
  recipients: [{ recipientId: 'me', repliedAt, videoPath: null, memo: null }],
});

describe('note-clock', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    mockNow = new Date(T0);
    mockCleanup = undefined;
    jest.clearAllMocks();
  });
  afterEach(() => jest.useRealTimers());

  it('NOTE-R7: 보이는 쪽지 중 아직 기다리는 가장 가까운 만료 시각을 고른다', () => {
    const now = new Date(T0);
    expect(nextNoteExpiry([], now)).toBeNull();
    expect(nextNoteExpiry([detail('a', 24 * HOUR), detail('b', 2 * HOUR), detail('c', -HOUR), undefined], now)).toBe(
      T0 + 2 * HOUR,
    );
    // 모두 답했으면 다시 그릴 일이 없다
    expect(nextNoteExpiry([detail('d', HOUR, '2026-12-08T00:00:00Z')], now)).toBeNull();
  });

  it('CHAT-R16: 가장 가까운 만료 시각에 한 번만 다시 그려 [답장하기] 대신 만료 표시가 보이게 한다(폴링 없음)', () => {
    const details = [detail('a', 24 * HOUR), detail('b', 2 * HOUR)];
    expect(useNoteNow(details)).toEqual(new Date(T0));
    // 타이머는 하나뿐이고, 만료 전에는 다시 그리지 않는다
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(2 * HOUR - 1);
    expect(mockSetNow).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(mockSetNow).toHaveBeenCalledTimes(1);
    expect(mockNow.getTime()).toBe(T0 + 2 * HOUR);
    expect(jest.getTimerCount()).toBe(0);

    // 다시 그리면 다음 만료(24시간)에 타이머 하나를 다시 둔다
    (mockCleanup as () => void)();
    useNoteNow(details);
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(22 * HOUR);
    expect(mockSetNow).toHaveBeenCalledTimes(2);
  });

  it('CHAT-R16: 기다리는 쪽지가 없으면 타이머를 두지 않고, 사라지면 타이머를 지운다', () => {
    useNoteNow([detail('a', HOUR, '2026-12-08T00:00:00Z')]);
    expect(jest.getTimerCount()).toBe(0);
    useNoteNow([detail('b', HOUR)]);
    expect(jest.getTimerCount()).toBe(1);
    (mockCleanup as () => void)();
    expect(jest.getTimerCount()).toBe(0);
  });
});

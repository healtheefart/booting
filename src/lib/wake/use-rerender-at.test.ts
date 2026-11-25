import { useRerenderAt } from './use-rerender-at';

// 훅 연결부만 확인한다. React와 타이머는 가짜로 바꾼다.
let mockCleanup: (() => void) | void;
let mockDeps: unknown[] = [];
const mockSetTick = jest.fn();
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, mockSetTick],
  useEffect: (fn: () => (() => void) | void, deps: unknown[]) => {
    mockDeps = deps;
    mockCleanup = fn();
  },
}));

describe('useRerenderAt', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-25T03:00:00Z'));
    mockSetTick.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('CTAB-R4: 깰 시각에 한 번 다시 그리게 하고, 언마운트 때 타이머를 지운다', () => {
    useRerenderAt(Date.parse('2026-11-25T03:00:05Z'));
    jest.advanceTimersByTime(4_000);
    expect(mockSetTick).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2_000);
    expect(mockSetTick).toHaveBeenCalledTimes(1);
    expect(mockDeps).toHaveLength(2);
  });

  it('CTAB-R4: 언마운트하면 타이머가 울리지 않는다(폴링 없음)', () => {
    useRerenderAt(Date.parse('2026-11-25T03:00:05Z'));
    (mockCleanup as () => void)();
    jest.advanceTimersByTime(60_000);
    expect(mockSetTick).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('CTAB-R4: 깰 시각이 없으면 타이머를 걸지 않는다', () => {
    useRerenderAt(null);
    expect(jest.getTimerCount()).toBe(0);
  });
});

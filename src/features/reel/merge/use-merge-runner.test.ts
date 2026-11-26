import { useMergeBar } from './use-merge-runner';
import type { MergeJob } from './types';

const mockRunner = {
  cancel: jest.fn(async () => undefined),
  choose: jest.fn(async () => 'permission_denied' as const),
  dismiss: jest.fn(async () => undefined),
  retry: jest.fn(async () => ({ ok: true as const })),
};
jest.mock('./runner-instance', () => ({ getMergeRunner: () => mockRunner }));

let mockJob: MergeJob | null = null;
jest.mock('./store', () => ({
  useMergeJobStore: (sel: (s: { job: MergeJob | null }) => unknown) => sel({ job: mockJob }),
}));

const mockOpenSettings = jest.fn(async () => undefined);
jest.mock('react-native', () => ({ Linking: { openSettings: () => mockOpenSettings() } }));

let mockState: unknown = null;
const mockSetState = jest.fn((v: unknown) => {
  mockState = v;
});
let mockCleanup: (() => void) | void;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: () => [mockState, mockSetState],
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => (() => void) | void) => {
    mockCleanup = fn();
  },
}));

const job = (over: Partial<MergeJob>): MergeJob => ({
  id: 'j1',
  request: { kind: 'day', dayKey: '2026-11-25', intent: 'ask' },
  status: 'done',
  progress: 1,
  skipped: 0,
  fileName: 'f.mp4',
  tempDir: 'd/',
  outputUri: null,
  error: null,
  ...over,
});

describe('useMergeBar', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockState = null;
    jest.clearAllMocks();
  });
  afterEach(() => jest.useRealTimers());

  it('MY-R6: 작업이 없으면 바 값이 없고 타이머도 없다', () => {
    mockJob = null;
    expect(useMergeBar().view).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('MY-R6: 끝났다는 안내는 정해진 시간 뒤에 스스로 닫히고, 먼저 사라지면 타이머를 지운다', () => {
    mockJob = job({ status: 'done' });
    const bar = useMergeBar();
    expect(bar.view?.tone).toBe('done');
    jest.advanceTimersByTime(3_000);
    expect(mockRunner.dismiss).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_500);
    expect(mockRunner.dismiss).toHaveBeenCalledTimes(1);

    useMergeBar();
    (mockCleanup as () => void)();
    jest.advanceTimersByTime(10_000);
    expect(mockRunner.dismiss).toHaveBeenCalledTimes(1);
  });

  it('MY-R6: 진행 중에는 스스로 닫지 않는다', () => {
    mockJob = job({ status: 'merging', progress: 0.5 });
    useMergeBar();
    jest.advanceTimersByTime(60_000);
    expect(mockRunner.dismiss).not.toHaveBeenCalled();
  });

  it('REEL-R6: 저장이 권한 때문에 거절되면 그 작업의 거절을 기억해 설정 안내를 보여 준다', async () => {
    mockJob = job({ status: 'ready' });
    await useMergeBar().onPress('save');
    expect(mockSetState).toHaveBeenLastCalledWith('j1');
    mockState = 'j1';
    expect(useMergeBar().view?.buttons.map((b) => b.id)).toEqual(['settings', 'save', 'share', 'close']);
  });

  it('REEL-R6: [설정 열기]는 기기 설정을 연다', async () => {
    mockJob = job({ status: 'failed', error: 'permission_denied' });
    await useMergeBar().onPress('settings');
    expect(mockOpenSettings).toHaveBeenCalled();
  });

  it('MY-R6: 거절이 아니면 거절 기억을 지운다', async () => {
    mockJob = job({ status: 'merging' });
    await useMergeBar().onPress('cancel');
    expect(mockSetState).toHaveBeenLastCalledWith(null);
  });
});

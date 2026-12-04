import type { MonthCells } from './pending';
import { calendarLayout, listLayout, serverStatus } from './screen-state';

describe('screen-state', () => {
  it('MY-R7: 서버 조회 상태는 오류 > 대기 > 준비 순으로 정한다', () => {
    expect(serverStatus({ isError: true, isPending: true })).toBe('error');
    expect(serverStatus({ isError: false, isPending: true })).toBe('loading');
    expect(serverStatus({ isError: false, isPending: false })).toBe('ready');
  });

  it('MY-R7: 서버 달 조회가 끝나지 않아도 캘린더 틀과 올리는 중 칸을 보여 준다', () => {
    const cells: MonthCells = { '2026-11-25': { items: [{ challengeId: 'c1', icon: null, pending: true, count: 1 }] } };
    for (const status of ['loading', 'error'] as const) {
      expect(calendarLayout(status, cells)).toEqual({ showCalendar: true, notice: status });
    }
    expect(calendarLayout('ready', {})).toEqual({ showCalendar: true, notice: null });
  });

  it('MY-R7: 서버 목록이 로딩·실패여도 올리는 중 행이 있으면 목록을 먼저 보이고 안내는 목록 안에 둔다', () => {
    expect(listLayout('loading', 2)).toEqual({ kind: 'items', notice: 'loading' });
    expect(listLayout('error', 1)).toEqual({ kind: 'items', notice: 'error' });
    expect(listLayout('ready', 3)).toEqual({ kind: 'items', notice: null });
  });

  it('MY-R2: 보일 행이 없으면 로딩·실패·빈 상태를 전체 화면으로 보여 준다', () => {
    expect(listLayout('loading', 0)).toEqual({ kind: 'loading', notice: null });
    expect(listLayout('error', 0)).toEqual({ kind: 'error', notice: null });
    expect(listLayout('ready', 0)).toEqual({ kind: 'empty', notice: null });
  });
});

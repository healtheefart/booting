import { addMonths, buildMonthGrid, cellMarks, monthOf } from './calendar';

describe('buildMonthGrid', () => {
  it('MY-R3: 2026-11 그리드는 일요일 시작 5주, 11/1은 일요일 칸', () => {
    const grid = buildMonthGrid('2026-11');
    expect(grid).toHaveLength(5);
    grid.forEach((week) => expect(week).toHaveLength(7));
    // 2026-11-01은 일요일이다.
    expect(grid[0]?.[0]).toEqual({ dayKey: '2026-11-01' });
    expect(grid[4]?.[1]).toEqual({ dayKey: '2026-11-30' });
    expect(grid[4]?.slice(2)).toEqual([null, null, null, null, null]);
  });

  it('MY-R3: 2027-02 그리드 28일', () => {
    const grid = buildMonthGrid('2027-02');
    const days = grid.flat().filter((c): c is { dayKey: string } => c !== null);
    expect(days).toHaveLength(28);
    expect(days[0]?.dayKey).toBe('2027-02-01');
    expect(days[27]?.dayKey).toBe('2027-02-28');
    // 2027-02-01은 월요일이다.
    expect(grid[0]?.[0]).toBeNull();
    expect(grid[0]?.[1]).toEqual({ dayKey: '2027-02-01' });
    grid.forEach((week) => expect(week).toHaveLength(7));
  });
});

describe('monthOf, addMonths', () => {
  it('dayKey에서 달을 꺼내고 달을 더한다', () => {
    expect(monthOf('2026-03-14')).toBe('2026-03');
    expect(addMonths('2026-11', 2)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-05', 0)).toBe('2026-05');
  });
});

describe('cellMarks', () => {
  it('MY-R3: 아이콘 있으면 icon, 없으면 dot', () => {
    const r = cellMarks([
      { challengeId: 'a', icon: '🏃' },
      { challengeId: 'b', icon: null },
    ]);
    expect(r.marks).toEqual([{ kind: 'icon', icon: '🏃' }, { kind: 'dot' }]);
    expect(r.more).toBe(0);
  });

  it('MY-R3: 챌린지 5개면 marks 3개, more 2', () => {
    const items = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ challengeId: id, icon: '💊' }));
    const r = cellMarks(items);
    expect(r.marks).toHaveLength(3);
    expect(r.more).toBe(2);
  });

  it('MY-R3: 3개 이하면 more 0', () => {
    const items = ['a', 'b', 'c'].map((id) => ({ challengeId: id, icon: null }));
    const r = cellMarks(items);
    expect(r.marks).toHaveLength(3);
    expect(r.more).toBe(0);
    expect(cellMarks([]).more).toBe(0);
  });
});

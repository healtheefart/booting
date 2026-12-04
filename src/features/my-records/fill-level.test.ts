import { dayFillLevel, fillShape, monthFillLevels } from './fill-level';
import type { MonthCells } from './pending';
import type { MyMonthRow } from './types';

const monthRow = (day_key: string, challenge_id: string, record_count: number): MyMonthRow => ({
  day_key,
  challenge_id,
  icon: null,
  record_count,
});

describe('my-records fill-level', () => {
  it('디자인: dayFillLevel은 0개 0, 최대치 3, 사이 값은 1~3', () => {
    expect(dayFillLevel(0, 5)).toBe(0);
    expect(dayFillLevel(1, 5)).toBe(1);
    expect(dayFillLevel(3, 5)).toBe(2);
    expect(dayFillLevel(5, 5)).toBe(3);
    expect(dayFillLevel(9, 5)).toBe(3);
    expect(dayFillLevel(2, 0)).toBe(1);
  });

  it('디자인: 칸 클립 수는 그날 서버 기록 수 합이고 그 달 최댓값에 견줘 채움 단계를 정함', () => {
    const rows = [
      monthRow('2026-11-03', 'c1', 3),
      monthRow('2026-11-03', 'c2', 3), // 같은 날 두 챌린지 합 6 = 그 달 최댓값
      monthRow('2026-11-04', 'c1', 1),
      monthRow('2026-11-05', 'c1', 4),
    ];
    const cells: MonthCells = {
      '2026-11-03': { items: [] },
      '2026-11-04': { items: [] },
      '2026-11-05': { items: [] },
    };
    expect(monthFillLevels(rows, cells)).toEqual({ '2026-11-03': 3, '2026-11-04': 1, '2026-11-05': 2 });
  });

  it('MY-R7: 서버 기록이 없고 올리는 중 항목만 있는 칸은 올리는 중 챌린지 수로 셈', () => {
    const rows = [monthRow('2026-11-03', 'c1', 4)];
    const cells: MonthCells = {
      '2026-11-03': { items: [{ challengeId: 'c1', icon: null, pending: true, count: 1 }] }, // 서버 합이 있으면 서버 합만
      '2026-11-07': {
        items: [
          { challengeId: 'c1', icon: null, pending: true, count: 1 },
          { challengeId: 'c2', icon: null, pending: true, count: 1 },
        ],
      },
    };
    // 3일 4개(최댓값) → 3, 7일 올리는 중 2개 → ceil(6/4) = 2
    expect(monthFillLevels(rows, cells)).toEqual({ '2026-11-03': 3, '2026-11-07': 2 });
    expect(monthFillLevels([], {})).toEqual({});
  });

  it('디자인: 채움 단계 모양은 0 빈 칸(track), 1 accentSoft, 2 일부 fill, 3 가득 fill', () => {
    expect(fillShape(0)).toEqual({ base: 'track', ratio: 0 });
    expect(fillShape(1)).toEqual({ base: 'accentSoft', ratio: 0 });
    expect(fillShape(2)).toEqual({ base: 'accentSoft', ratio: 0.5 });
    expect(fillShape(3)).toEqual({ base: 'fill', ratio: 1 });
  });
});

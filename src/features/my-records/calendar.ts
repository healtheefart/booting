// 내 기록 캘린더(MY-R3): 월 그리드와 칸 표시.

export type CalendarCell = { dayKey: string } | null;

export type CellMark = { kind: 'icon'; icon: string } | { kind: 'dot' };

function parseMonth(month: string): { y: number; m: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new Error(`잘못된 month: ${month}`);
  return { y: Number(match[1]), m: Number(match[2]) };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 'YYYY-MM-DD' → 'YYYY-MM' */
export function monthOf(dayKey: string): string {
  return dayKey.slice(0, 7);
}

/** 'YYYY-MM'에 n달을 더한다(음수 가능). */
export function addMonths(month: string, n: number): string {
  const { y, m } = parseMonth(month);
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${pad2((((index % 12) + 12) % 12) + 1)}`;
}

/**
 * 월 그리드. 일요일 시작, 주마다 7칸, 그 달이 아닌 칸은 null.
 * 요일은 Date.UTC로 계산해서 기기 시간대와 상관없다.
 */
export function buildMonthGrid(month: string): CalendarCell[][] {
  const { y, m } = parseMonth(month);
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const cells: CalendarCell[] = Array.from({ length: firstWeekday }, () => null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({ dayKey: `${month}-${pad2(d)}` });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** 칸 표시: 챌린지마다 아이콘(없으면 점), max개를 넘으면 나머지 수를 more로(“+N”). */
export function cellMarks(
  items: { challengeId: string; icon: string | null }[],
  max = 3,
): { marks: CellMark[]; more: number } {
  const marks = items
    .slice(0, max)
    .map((it): CellMark => (it.icon ? { kind: 'icon', icon: it.icon } : { kind: 'dot' }));
  return { marks, more: Math.max(items.length - max, 0) };
}

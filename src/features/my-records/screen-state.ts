// 내 기록 탭이 무엇을 그릴지 정한다(MY-R2, R7). 서버 조회를 기다리거나 실패해도(오프라인 포함)
// 캘린더 틀·달 넘기기·대기열의 "올리는 중" 항목은 항상 그린다. 로딩·실패는 그 안의 안내 한 줄로 둔다.
import type { MonthCells } from './pending';

export type ServerStatus = 'ready' | 'loading' | 'error';

export function serverStatus(q: { isError: boolean; isPending: boolean }): ServerStatus {
  if (q.isError) return 'error';
  return q.isPending ? 'loading' : 'ready';
}

/** 캘린더는 늘 그린다. 서버가 준비되지 않았으면 캘린더 아래에 안내(+다시 시도)를 둔다. */
export function calendarLayout(
  status: ServerStatus,
  // 칸 내용과 상관없이 틀을 그리므로 쓰지 않는다. 호출하는 쪽이 같은 값을 넘기게 해 의도를 드러낸다.
  _cells: MonthCells,
): { showCalendar: true; notice: 'loading' | 'error' | null } {
  return { showCalendar: true, notice: status === 'ready' ? null : status };
}

/** 목록: 보일 행(올리는 중 포함)이 있으면 목록을 먼저 그리고 안내는 목록 안에 둔다. 없으면 전체 화면 상태. */
export function listLayout(
  status: ServerStatus,
  itemCount: number,
): { kind: 'items' | 'loading' | 'error' | 'empty'; notice: 'loading' | 'error' | null } {
  if (itemCount > 0) return { kind: 'items', notice: status === 'ready' ? null : status };
  if (status === 'ready') return { kind: 'empty', notice: null };
  return { kind: status, notice: null };
}

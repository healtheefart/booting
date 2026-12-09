// 떠 있는 하단 탭 바 높이(ADR-0041, Review Focus 5). 라벨은 큰 글씨 모드·OS 배율을 곱한 최종 크기로 받는다.
import { space, touch } from '@/src/lib/theme';

/** 알약 안쪽 여백(위아래·좌우). 탭 칸이 알약 가장자리에서 이만큼 떨어진다. */
export const TAB_BAR_PILL_PADDING = space.xs;
/** 탭 칸 안 위아래 여백 */
export const TAB_ITEM_PADDING = space.sm;
/** 알약 위쪽 틈(화면 내용과 알약 사이) */
export const TAB_BAR_TOP_GAP = space.sm;
/** 알약 아래 틈(안전 영역 위) */
export const TAB_BAR_BOTTOM_GAP = space.sm;

/** 탭 칸 하나의 높이: 아이콘 + 틈 + 라벨(줄 높이 1.4) + 위아래 여백. 터치 44pt 이상. */
export function tabItemHeight({ labelPx, iconSize }: { labelPx: number; iconSize: number }): number {
  return Math.max(touch.min, TAB_ITEM_PADDING * 2 + iconSize + space.xs + Math.ceil(labelPx * 1.4));
}

/** 알약 높이: 탭 칸 + 알약 안쪽 위아래 여백. 모서리 반지름은 이 값의 절반이다. */
export function tabBarPillHeight(args: { labelPx: number; iconSize: number }): number {
  return tabItemHeight(args) + TAB_BAR_PILL_PADDING * 2;
}

/** 하단 탭 바가 화면 아래에서 차지하는 전체 높이: 위 틈 + 알약 + 아래 틈 + 아래 안전 영역. */
export function tabBarHeight({
  labelPx,
  iconSize,
  bottomInset,
}: {
  labelPx: number;
  iconSize: number;
  bottomInset: number;
}): number {
  return TAB_BAR_TOP_GAP + tabBarPillHeight({ labelPx, iconSize }) + TAB_BAR_BOTTOM_GAP + bottomInset;
}

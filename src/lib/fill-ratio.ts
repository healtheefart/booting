// 쌓인 양 막대(디자인 중심 1)의 채움 비율. 진행 값은 기존 계산(`challenge_progress`)이 준 것만 넣는다.

/** value / goal을 0~1로 자른다. goal이 0 이하이거나 어느 값이 NaN·무한이면 0. */
export function fillRatio(value: number, goal: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(goal) || goal <= 0) return 0;
  return Math.min(1, Math.max(0, value / goal));
}

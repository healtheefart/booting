// 움직임 토큰(ADR-0041). OS '동작 줄이기'가 켜져 있으면 모든 움직임은 바로 바뀐다(길이 0).

export const motion = {
  /** 누르는 동안 줄어드는 배율 */
  pressScale: 0.97,
  /** 눌림 반응 길이(ms) */
  pressMs: 180,
  /** 튀어 오르는 움직임 길이(ms) */
  springMs: 500,
  /** 나타날 때 아래에서 올라오는 거리(pt) */
  appearOffset: 8,
  /** 나타나는 길이(ms) */
  appearMs: 300,
  /** 목록 항목이 차례로 나타날 때 사이 지연(ms) */
  staggerMs: 80,
  /** 튀어 오르는 곡선 cubic-bezier(.32,1.28,.52,1) */
  overshoot: [0.32, 1.28, 0.52, 1],
} as const;

/** 동작 줄이기면 0, 아니면 받은 길이 그대로. */
export function motionDuration(ms: number, reduceMotion: boolean): number {
  return reduceMotion ? 0 : ms;
}

// 찌르기 문구(SOC-R3, R10). 같은 문구는 이 파일 한 곳에만 둔다.
// not_participant는 챌린지 기능 문구를, 그 밖의 코드는 그룹 rpcErrorMessage를 쓴다(nudge.ts).
export const nudgeStrings = {
  button: '찌르기',
  /** 접근성 레이블 '{닉네임}님 찌르기' */
  buttonLabel: (name: string) => `${name}님 찌르기`,
  recordedToday: '오늘 기록함',
  cooldown: (minutes: number) => `${minutes}분 뒤에 다시 찌를 수 있어요`,
  /** nudge_cooldown인데 남은 시간을 알 수 없을 때 */
  cooldownUnknown: '잠시 뒤에 다시 찌를 수 있어요.',
  errors: {
    already_recorded: '오늘 이미 기록했어요',
    nudge_self: '나에게는 찌를 수 없어요.',
    nudge_budget: '예산형 챌린지는 찌를 수 없어요.',
    // 기록 오류 문구(src/features/records/errors.ts)의 앞부분과 같다
    challenge_not_active: '챌린지 기간이 아니에요.',
  } as Record<string, string>,
} as const;
